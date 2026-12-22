#!/usr/bin/env ruby
# Zero-dependency static + Daily Challenge leaderboard server for Terra Incognita
require 'socket'
require 'uri'
require 'json'
require 'fileutils'
require 'time'
require 'securerandom'
require 'net/http'

PORT = (ENV['PORT'] || ARGV[0] || 8092).to_i
ROOT = File.expand_path(__dir__)
SCORES_FILE = File.join(ROOT, 'data', 'daily-scores.json')
DAILY_AI_CACHE_FILE = File.join(ROOT, 'data', 'daily-ai-cache.json')
STORE_MUTEX = Mutex.new
DAILY_AI_MUTEX = Mutex.new
ROOMS_MUTEX = Mutex.new
GROUP_ROOMS = {}
CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'.chars.freeze
TOTAL_GROUP_ROUNDS = 7

MIME_TYPES = {
  '.html' => 'text/html; charset=utf-8',
  '.css'  => 'text/css; charset=utf-8',
  '.js'   => 'application/javascript; charset=utf-8',
  '.json' => 'application/json; charset=utf-8',
  '.svg'  => 'image/svg+xml',
  '.png'  => 'image/png',
  '.jpg'  => 'image/jpeg',
  '.ico'  => 'image/x-icon',
}.freeze

def fnv1a_hash(str)
  h = 2166136261
  str.each_byte do |b|
    h ^= b
    h = (h * 16777619) & 0xffffffff
  end
  h
end

def seeded_cohort_for_date(date_key)
  rng = Random.new(fnv1a_hash("TERRA-FLEET-#{date_key}"))
  # Daily fleet size varies organically (260..380) and daily mean shifts slightly (408..432)
  fleet_size = 260 + rng.rand(121)
  daily_mean = 408.0 + rng.rand * 24.0
  daily_sd = 135.0

  scores = []
  fleet_size.times do
    u1 = [rng.rand, 1e-9].max
    u2 = rng.rand
    z = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math::PI * u2)
    pts = (daily_mean + z * daily_sd).round
    pts = 0 if pts < 0
    pts = 700 if pts > 700
    scores << pts
  end
  scores
end

def load_real_scores
  return {} unless File.file?(SCORES_FILE)
  JSON.parse(File.read(SCORES_FILE))
rescue
  {}
end

def save_real_scores(data)
  FileUtils.mkdir_p(File.dirname(SCORES_FILE))
  File.write(SCORES_FILE, JSON.pretty_generate(data))
end

def compute_daily_stats(date_key, player_points)
  pts = player_points.to_i
  pts = 0 if pts < 0
  pts = 700 if pts > 700

  real_map = STORE_MUTEX.synchronize { load_real_scores }
  real_scores = Array(real_map[date_key]).map { |entry| entry['totalPoints'].to_i }
  cohort = seeded_cohort_for_date(date_key) + real_scores

  avg = cohort.empty? ? 0 : (cohort.sum.to_f / cohort.length).round

  if pts <= 0
    percentile = 0
  elsif pts >= 700
    percentile = 100
  else
    below = cohort.count { |s| s < pts }
    equal = cohort.count { |s| s == pts }
    percentile = (((below + 0.5 * equal) / cohort.length.to_f) * 100.0).round
    percentile = [[percentile, 1].max, 99].min
  end

  {
    dateKey: date_key,
    totalPoints: pts,
    percentile: percentile,
    totalExplorers: cohort.length,
    avgPoints: avg,
  }
end

def send_json(sock, status_code, status_text, payload)
  body = JSON.generate(payload)
  sock.write(
    "HTTP/1.1 #{status_code} #{status_text}\r\n" \
    "Content-Type: application/json; charset=utf-8\r\n" \
    "Content-Length: #{body.bytesize}\r\n" \
    "Cache-Control: no-cache\r\n" \
    "Connection: close\r\n\r\n#{body}"
  )
end

def generate_ai_geography_question(api_key, country, continent, difficulty, topic, avoid_prompts)
  return nil if api_key.to_s.strip.empty?

  topic_label = case topic
                when 'capitals' then 'Capitals & Cities (national capital, major cities, ports, or urban geography)'
                when 'water' then 'Waterways & Coasts (rivers, lakes, oceans, seas, straits, canals, or reefs)'
                when 'landforms' then 'Landforms & Peaks (mountains, volcanoes, deserts, plateaus, islands, or glaciers)'
                when 'borders' then 'Borders & Extremes (neighboring countries, enclaves, records, climates, or coordinates)'
                else 'any interesting physical or political geography topic'
                end

  avoid_block = if avoid_prompts && !avoid_prompts.empty?
                  "\nDo NOT repeat or closely paraphrase any of these already-asked questions:\n- " +
                    avoid_prompts.first(10).join("\n- ")
                else
                  ''
                end

  prompt_text = <<~PROMPT
    Create ONE original, 100% factually accurate multiple-choice geography question about #{country} (#{continent}).
    Difficulty: #{difficulty} (easy = famous facts, medium = regional geography, hard = specific physical/political geography, expert = grandmaster cartography).
    Topic focus: #{topic_label}.
    Rules:
    - The player already knows the country is #{country}, so NEVER ask "What country is this?" and NEVER include "#{country}" or its demonym as a giveaway inside the correct choice.
    - Provide exactly 4 distinct, plausible choices with index 0 being the single unambiguously correct answer.
    - Include a crisp 1-sentence factual explanation ("note").#{avoid_block}
    Return strict JSON ONLY with keys: {"prompt": string, "choices": [string, string, string, string], "answerIndex": 0, "note": string, "type": "capitals"|"water"|"landforms"|"borders", "difficulty": "#{difficulty}"}.
  PROMPT

  uri = URI("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=#{URI.encode_www_form_component(api_key.strip)}")
  http = Net::HTTP.new(uri.host, uri.port)
  http.use_ssl = true
  http.open_timeout = 4
  http.read_timeout = 5

  req = Net::HTTP::Post.new(uri.request_uri)
  req['Content-Type'] = 'application/json'
  req.body = JSON.generate({
    contents: [{ parts: [{ text: prompt_text }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.85,
    },
  })

  res = http.request(req)
  return nil unless res.is_a?(Net::HTTPSuccess)

  parsed = JSON.parse(res.body)
  raw_text = parsed.dig('candidates', 0, 'content', 'parts', 0, 'text')
  return nil unless raw_text

  q = JSON.parse(raw_text)
  return nil unless q['prompt'].is_a?(String) && q['choices'].is_a?(Array) && q['choices'].length == 4
  q['answerIndex'] = 0 unless q['answerIndex'].is_a?(Integer) && q['answerIndex'].between?(0, 3)
  q
rescue => e
  warn "AI question generation fallback: #{e.message}"
  nil
end

def load_daily_ai_cache
  return {} unless File.file?(DAILY_AI_CACHE_FILE)
  JSON.parse(File.read(DAILY_AI_CACHE_FILE))
rescue
  {}
end

def save_daily_ai_cache(cache)
  FileUtils.mkdir_p(File.dirname(DAILY_AI_CACHE_FILE))
  File.write(DAILY_AI_CACHE_FILE, JSON.pretty_generate(cache))
end

def generate_ai_batch_questions(api_key, stops)
  return nil if api_key.to_s.strip.empty? || !stops.is_a?(Array) || stops.empty?

  lines = stops.each_with_index.map do |s, idx|
    topic_str = (s['topic'] && s['topic'] != 'any') ? s['topic'] : 'any'
    "#{idx + 1}. Country: #{s['country']} (#{s['continent']}) | Difficulty: #{s['difficulty'] || 'medium'} | Topic: #{topic_str}"
  end.join("\n")

  prompt_text = <<~PROMPT
    Create #{stops.length} original, 100% factually accurate multiple-choice geography questions—one for each numbered destination below, in exact order:
    #{lines}

    Rules for EVERY question:
    - The player already knows the country name, so NEVER ask "What country is this?" and NEVER leak the country name or its demonym as a giveaway inside the correct choice.
    - Provide exactly 4 distinct, plausible choices with index 0 being the single unambiguously correct answer.
    - Match the requested difficulty (easy = famous facts, medium = regional geography, hard = specific physical/political geography, expert = grandmaster cartography) and topic (capitals, water, landforms, or borders).
    - Include a crisp 1-sentence factual explanation ("note").
    Return strict JSON ONLY as an array of #{stops.length} objects:
    [{"prompt": string, "choices": [string, string, string, string], "answerIndex": 0, "note": string, "type": "capitals"|"water"|"landforms"|"borders", "difficulty": "easy"|"medium"|"hard"|"expert"}]
  PROMPT

  uri = URI("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=#{URI.encode_www_form_component(api_key.strip)}")
  http = Net::HTTP.new(uri.host, uri.port)
  http.use_ssl = true
  http.open_timeout = 5
  http.read_timeout = 12

  req = Net::HTTP::Post.new(uri.request_uri)
  req['Content-Type'] = 'application/json'
  req.body = JSON.generate({
    contents: [{ parts: [{ text: prompt_text }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.8,
    },
  })

  res = http.request(req)
  return nil unless res.is_a?(Net::HTTPSuccess)

  parsed = JSON.parse(res.body)
  raw_text = parsed.dig('candidates', 0, 'content', 'parts', 0, 'text')
  return nil unless raw_text

  arr = JSON.parse(raw_text)
  return nil unless arr.is_a?(Array) && arr.length == stops.length

  valid = arr.each_with_index.map do |q, idx|
    return nil unless q.is_a?(Hash) && q['prompt'].is_a?(String) && q['choices'].is_a?(Array) && q['choices'].length == 4
    {
      'prompt' => q['prompt'],
      'choices' => q['choices'].map(&:to_s),
      'answerIndex' => (q['answerIndex'].is_a?(Integer) && q['answerIndex'].between?(0, 3)) ? q['answerIndex'] : 0,
      'note' => q['note'].to_s.empty? ? "A geography fact about #{stops[idx]['country']}." : q['note'].to_s,
      'type' => %w[capitals water landforms borders].include?(q['type'].to_s) ? q['type'].to_s : (stops[idx]['topic'] || 'landforms'),
      'difficulty' => %w[easy medium hard expert].include?(q['difficulty'].to_s) ? q['difficulty'].to_s : (stops[idx]['difficulty'] || 'medium'),
      'isAI' => true,
    }
  end
  valid
rescue => e
  warn "AI batch question generation fallback: #{e.message}"
  nil
end

# ==========================================================================
# Multiplayer Group Expedition Rooms (in-memory, thread-safe)
# ==========================================================================

def now_ms
  (Time.now.to_f * 1000).to_i
end

def generate_room_code
  loop do
    code = Array.new(6) { CODE_ALPHABET.sample }.join
    return code unless GROUP_ROOMS.key?(code)
  end
end

def sanitize_name(raw, fallback)
  cleaned = raw.to_s.strip.gsub(/\s+/, ' ')[0, 24]
  cleaned.empty? ? fallback : cleaned
end

def prune_stale_rooms
  cutoff = Time.now.to_i - (6 * 3600)
  GROUP_ROOMS.delete_if { |_, r| r[:createdAt] < cutoff }
end

def advance_room_if_ready(room)
  return unless room[:status] == 'playing' && room[:roundState] == 'round_complete'
  return unless room[:nextRoundAt] && now_ms >= room[:nextRoundAt]

  if room[:currentRound] + 1 >= TOTAL_GROUP_ROUNDS
    room[:status] = 'finished'
    room[:roundState] = 'finished'
    room[:nextRoundAt] = nil
  else
    room[:currentRound] += 1
    room[:roundState] = 'question'
    room[:nextRoundAt] = nil
  end
end

def check_round_completion(room)
  return unless room[:status] == 'playing' && room[:roundState] == 'question'
  active_players = room[:players].reject { |p| p[:isSpectator] }
  return if active_players.empty?

  r_idx = room[:currentRound]
  all_answered = active_players.all? { |p| p[:answers].key?(r_idx) }
  if all_answered
    room[:roundState] = 'round_complete'
    room[:nextRoundAt] = now_ms + 3200
  end
end

def serialize_room(room)
  advance_room_if_ready(room)
  r_idx = room[:currentRound]
  active_players = room[:players].reject { |p| p[:isSpectator] }
  answered_count = active_players.count { |p| p[:answers].key?(r_idx) }

  sorted_players = room[:players].sort_by do |p|
    [p[:isSpectator] ? 1 : 0, -p[:totalPoints], -p[:score], p[:joinedAt]]
  end

  {
    code: room[:code],
    status: room[:status],
    currentRound: room[:currentRound],
    totalRounds: TOTAL_GROUP_ROUNDS,
    roundState: room[:roundState],
    nextRoundAt: room[:nextRoundAt],
    serverNow: now_ms,
    settings: room[:settings],
    aiQuestions: room[:aiQuestions],
    activePlayerCount: active_players.length,
    answeredCount: answered_count,
    players: sorted_players.map do |p|
      cur_ans = p[:answers][r_idx]
      {
        id: p[:id],
        name: p[:name],
        isHost: p[:isHost],
        isSpectator: p[:isSpectator],
        score: p[:score],
        totalPoints: p[:totalPoints],
        answeredCurrent: !cur_ans.nil?,
        lastRoundCorrect: cur_ans ? cur_ans[:isCorrect] : nil,
        lastRoundPoints: cur_ans ? cur_ans[:points] : nil,
        lastCountry: cur_ans ? cur_ans[:country] : nil,
        answersCount: p[:answers].length,
      }
    end,
  }
end

server = TCPServer.new('127.0.0.1', PORT)
$stdout.sync = true
puts "Terra Incognita serving at http://127.0.0.1:#{PORT}"

loop do
  client = server.accept
  Thread.new(client) do |sock|
    begin
      request_line = sock.gets
      next unless request_line

      method, raw_path = request_line.split(' ', 3)
      headers = {}
      while (line = sock.gets)
        break if line == "\r\n" || line == "\n"
        k, v = line.split(':', 2)
        headers[k.downcase.strip] = v.strip if k && v
      end

      content_length = headers['content-length'].to_i
      req_body = content_length > 0 ? sock.read(content_length) : ''

      path_part, query_part = (raw_path || '/').split('?', 2)
      path_only = URI.decode_www_form_component(path_part)
      params = query_part ? URI.decode_www_form(query_part).to_h : {}

      if method == 'GET' && path_only == '/api/daily/stats'
        date_key = (params['date'] || Time.now.strftime('%Y-%m-%d')).gsub(/[^0-9\-]/, '')
        points = params['points'].to_i
        send_json(sock, 200, 'OK', compute_daily_stats(date_key, points))
        next
      end

      # ---- Optional Live AI Cartographer Endpoints ----
      if method == 'GET' && path_only == '/api/ai/status'
        send_json(sock, 200, 'OK', { configured: !ENV['GEMINI_API_KEY'].to_s.strip.empty? })
        next
      end

      if method == 'POST' && path_only == '/api/ai/question'
        payload = JSON.parse(req_body) rescue {}
        api_key = (payload['apiKey'].to_s.strip.empty? ? ENV['GEMINI_API_KEY'].to_s.strip : payload['apiKey'].to_s.strip)
        if api_key.empty?
          send_json(sock, 503, 'Service Unavailable', { error: 'No Gemini API key configured.' })
          next
        end
        q = generate_ai_geography_question(
          api_key,
          payload['country'].to_s,
          payload['continent'].to_s,
          payload['difficulty'].to_s,
          payload['topic'].to_s,
          Array(payload['avoidPrompts']).map(&:to_s)
        )
        if q
          send_json(sock, 200, 'OK', { question: q })
        else
          send_json(sock, 502, 'Bad Gateway', { error: 'AI generation unavailable; falling back to local bank.' })
        end
        next
      end

      if method == 'POST' && path_only == '/api/ai/daily'
        payload = JSON.parse(req_body) rescue {}
        date_key = (payload['dateKey'] || Time.now.strftime('%Y-%m-%d')).to_s.gsub(/[^0-9\-]/, '')
        stops = Array(payload['stops'])
        api_key = (payload['apiKey'].to_s.strip.empty? ? ENV['GEMINI_API_KEY'].to_s.strip : payload['apiKey'].to_s.strip)

        # 1. Check server-side daily cache first so ALL players on this date get identical AI questions
        cached_qs = DAILY_AI_MUTEX.synchronize { load_daily_ai_cache[date_key] }
        if cached_qs.is_a?(Array) && cached_qs.length == stops.length && !stops.empty?
          send_json(sock, 200, 'OK', { dateKey: date_key, questions: cached_qs, cached: true })
          next
        end

        if api_key.empty? || stops.empty?
          send_json(sock, 503, 'Service Unavailable', { error: 'No cached daily AI quiz and no Gemini API key configured.' })
          next
        end

        generated = generate_ai_batch_questions(api_key, stops)
        if generated
          DAILY_AI_MUTEX.synchronize do
            cache = load_daily_ai_cache
            # Keep first-writer-wins if two players triggered simultaneously
            cache[date_key] ||= generated
            save_daily_ai_cache(cache)
            generated = cache[date_key]
          end
          send_json(sock, 200, 'OK', { dateKey: date_key, questions: generated, cached: false })
        else
          send_json(sock, 502, 'Bad Gateway', { error: 'Daily AI generation unavailable; falling back to local bank.' })
        end
        next
      end

      # ---- Group Multiplayer Endpoints ----
      if method == 'POST' && path_only == '/api/group/create'
        payload = JSON.parse(req_body) rescue {}
        region = (payload['region'] || 'Whole Globe').to_s
        difficulty = (payload['difficulty'] || 'medium').to_s
        topics = Array(payload['topics']).map(&:to_s)
        same_questions = payload.key?('sameQuestions') ? !!payload['sameQuestions'] : true
        host_plays = payload.key?('hostPlays') ? !!payload['hostPlays'] : true
        host_name = sanitize_name(payload['hostName'], 'Captain')

        res = ROOMS_MUTEX.synchronize do
          prune_stale_rooms
          code = generate_room_code
          host_id = SecureRandom.hex(8)
          shared_seed = "GROUP-#{code}-#{SecureRandom.hex(4)}"
          room = {
            code: code,
            hostId: host_id,
            createdAt: Time.now.to_i,
            status: 'lobby',
            currentRound: 0,
            roundState: 'lobby',
            nextRoundAt: nil,
            settings: {
              region: region,
              difficulty: difficulty,
              topics: topics,
              sameQuestions: same_questions,
              hostPlays: host_plays,
              sharedSeed: shared_seed,
            },
            players: [
              {
                id: host_id,
                name: host_name,
                isHost: true,
                isSpectator: !host_plays,
                joinedAt: now_ms,
                score: 0,
                totalPoints: 0,
                answers: {},
              },
            ],
          }
          GROUP_ROOMS[code] = room
          { code: code, playerId: host_id, room: serialize_room(room) }
        end

        send_json(sock, 200, 'OK', res)
        next
      end

      if method == 'POST' && path_only == '/api/group/config'
        payload = JSON.parse(req_body) rescue {}
        code = payload['code'].to_s.upcase.strip
        player_id = payload['playerId'].to_s

        err, res = ROOMS_MUTEX.synchronize do
          room = GROUP_ROOMS[code]
          if !room
            ['Room not found', nil]
          elsif room[:hostId] != player_id
            ['Only the host can update group settings', nil]
          elsif room[:status] != 'lobby'
            ['Cannot change settings after the game has started', nil]
          else
            if payload.key?('sameQuestions')
              room[:settings][:sameQuestions] = !!payload['sameQuestions']
            end
            if payload.key?('hostPlays')
              hp = !!payload['hostPlays']
              room[:settings][:hostPlays] = hp
              host_p = room[:players].find { |p| p[:id] == player_id }
              host_p[:isSpectator] = !hp if host_p
            end
            if payload.key?('hostName')
              host_p = room[:players].find { |p| p[:id] == player_id }
              host_p[:name] = sanitize_name(payload['hostName'], 'Captain') if host_p
            end
            [nil, { room: serialize_room(room) }]
          end
        end

        if err
          send_json(sock, 400, 'Bad Request', { error: err })
        else
          send_json(sock, 200, 'OK', res)
        end
        next
      end

      if method == 'POST' && path_only == '/api/group/join'
        payload = JSON.parse(req_body) rescue {}
        code = payload['code'].to_s.upcase.gsub(/[^A-Z0-9]/, '')
        name = sanitize_name(payload['playerName'], 'Explorer')

        err, res = ROOMS_MUTEX.synchronize do
          room = GROUP_ROOMS[code]
          if !room
            ['No group found with that 6-character code.', nil]
          elsif room[:status] != 'lobby'
            ['That expedition has already set sail!', nil]
          elsif room[:players].length >= 24
            ['This crew is full (maximum 24 explorers).', nil]
          else
            pid = SecureRandom.hex(8)
            room[:players] << {
              id: pid,
              name: name,
              isHost: false,
              isSpectator: false,
              joinedAt: now_ms,
              score: 0,
              totalPoints: 0,
              answers: {},
            }
            [nil, { code: code, playerId: pid, room: serialize_room(room) }]
          end
        end

        if err
          send_json(sock, 404, 'Not Found', { error: err })
        else
          send_json(sock, 200, 'OK', res)
        end
        next
      end

      if method == 'POST' && path_only == '/api/group/start'
        payload = JSON.parse(req_body) rescue {}
        code = payload['code'].to_s.upcase.strip
        player_id = payload['playerId'].to_s
        use_ai = !!payload['useAi']
        stops = Array(payload['stops'])
        api_key = (payload['apiKey'].to_s.strip.empty? ? ENV['GEMINI_API_KEY'].to_s.strip : payload['apiKey'].to_s.strip)

        can_start_err = nil
        should_gen_shared_ai = false
        ROOMS_MUTEX.synchronize do
          room = GROUP_ROOMS[code]
          if !room
            can_start_err = 'Room not found.'
          elsif room[:hostId] != player_id
            can_start_err = 'Only the host can start the expedition.'
          elsif room[:status] != 'lobby'
            can_start_err = 'Expedition has already started.'
          else
            active = room[:players].reject { |p| p[:isSpectator] }
            if active.length < 2
              can_start_err = 'At least 2 active players are required to start a group expedition.'
            else
              should_gen_shared_ai = use_ai && room[:settings][:sameQuestions] && !api_key.empty? && !stops.empty?
            end
          end
        end

        if can_start_err
          send_json(sock, 400, 'Bad Request', { error: can_start_err })
          next
        end

        # Generate shared AI questions outside the mutex so other requests aren't blocked
        shared_ai_qs = should_gen_shared_ai ? generate_ai_batch_questions(api_key, stops) : nil

        err, res = ROOMS_MUTEX.synchronize do
          room = GROUP_ROOMS[code]
          if !room || room[:status] != 'lobby'
            ['Room could not be started.', nil]
          else
            room[:aiQuestions] = shared_ai_qs
            room[:status] = 'playing'
            room[:currentRound] = 0
            room[:roundState] = 'question'
            room[:nextRoundAt] = nil
            [nil, { room: serialize_room(room) }]
          end
        end

        if err
          send_json(sock, 400, 'Bad Request', { error: err })
        else
          send_json(sock, 200, 'OK', res)
        end
        next
      end

      if method == 'POST' && path_only == '/api/group/answer'
        payload = JSON.parse(req_body) rescue {}
        code = payload['code'].to_s.upcase.strip
        player_id = payload['playerId'].to_s
        round_idx = payload['roundIndex'].to_i
        is_correct = !!payload['isCorrect']
        pts = [[payload['points'].to_i, 0].max, 100].min
        country = payload['country'].to_s[0, 60]

        err, res = ROOMS_MUTEX.synchronize do
          room = GROUP_ROOMS[code]
          if !room
            ['Room not found.', nil]
          else
            advance_room_if_ready(room)
            player = room[:players].find { |p| p[:id] == player_id }
            if !player || player[:isSpectator]
              ['Player not active in this room.', nil]
            elsif room[:status] != 'playing' || round_idx != room[:currentRound]
              [nil, { room: serialize_room(room) }]
            else
              unless player[:answers].key?(round_idx)
                player[:answers][round_idx] = {
                  isCorrect: is_correct,
                  points: is_correct ? pts : 0,
                  country: country,
                  timedOut: !!payload['timedOut'],
                }
                player[:score] += 1 if is_correct
                player[:totalPoints] += (is_correct ? pts : 0)
              end
              check_round_completion(room)
              [nil, { room: serialize_room(room) }]
            end
          end
        end

        if err
          send_json(sock, 400, 'Bad Request', { error: err })
        else
          send_json(sock, 200, 'OK', res)
        end
        next
      end

      if method == 'POST' && path_only == '/api/group/next'
        payload = JSON.parse(req_body) rescue {}
        code = payload['code'].to_s.upcase.strip
        player_id = payload['playerId'].to_s

        err, res = ROOMS_MUTEX.synchronize do
          room = GROUP_ROOMS[code]
          if !room || room[:hostId] != player_id
            ['Unauthorized or room not found.', nil]
          else
            if room[:status] == 'playing' && room[:roundState] == 'round_complete'
              room[:nextRoundAt] = now_ms
              advance_room_if_ready(room)
            end
            [nil, { room: serialize_room(room) }]
          end
        end

        if err
          send_json(sock, 400, 'Bad Request', { error: err })
        else
          send_json(sock, 200, 'OK', res)
        end
        next
      end

      if method == 'POST' && path_only == '/api/group/leave'
        payload = JSON.parse(req_body) rescue {}
        code = payload['code'].to_s.upcase.strip
        player_id = payload['playerId'].to_s

        ROOMS_MUTEX.synchronize do
          room = GROUP_ROOMS[code]
          if room
            room[:players].reject! { |p| p[:id] == player_id }
            check_round_completion(room)
          end
        end
        send_json(sock, 200, 'OK', { ok: true })
        next
      end

      if method == 'GET' && path_only == '/api/group/state'
        code = params['code'].to_s.upcase.strip
        room_json = ROOMS_MUTEX.synchronize do
          room = GROUP_ROOMS[code]
          room ? serialize_room(room) : nil
        end
        if room_json
          send_json(sock, 200, 'OK', { room: room_json })
        else
          send_json(sock, 404, 'Not Found', { error: 'Group room not found.' })
        end
        next
      end

      if method == 'POST' && path_only == '/api/daily/score'
        payload = JSON.parse(req_body) rescue {}
        date_key = (payload['dateKey'] || Time.now.strftime('%Y-%m-%d')).to_s.gsub(/[^0-9\-]/, '')
        points = [[payload['totalPoints'].to_i, 0].max, 700].min
        correct = [[payload['correctCount'].to_i, 0].max, 7].min

        STORE_MUTEX.synchronize do
          all_scores = load_real_scores
          all_scores[date_key] ||= []
          all_scores[date_key] << {
            'totalPoints' => points,
            'correctCount' => correct,
            'recordedAt' => Time.now.utc.iso8601,
          }
          save_real_scores(all_scores)
        end

        send_json(sock, 200, 'OK', compute_daily_stats(date_key, points))
        next
      end

      path_only = '/index.html' if path_only == '/'
      clean_path = File.expand_path(File.join(ROOT, path_only))

      if clean_path.start_with?(ROOT) && File.file?(clean_path)
        body = File.binread(clean_path)
        ext = File.extname(clean_path).downcase
        mime = MIME_TYPES[ext] || 'application/octet-stream'
        sock.write(
          "HTTP/1.1 200 OK\r\n" \
          "Content-Type: #{mime}\r\n" \
          "Content-Length: #{body.bytesize}\r\n" \
          "Cache-Control: no-cache\r\n" \
          "Connection: close\r\n\r\n"
        )
        sock.write(body) unless method == 'HEAD'
      else
        msg = 'Not Found'
        sock.write(
          "HTTP/1.1 404 Not Found\r\n" \
          "Content-Type: text/plain\r\n" \
          "Content-Length: #{msg.bytesize}\r\n" \
          "Connection: close\r\n\r\n#{msg}"
        )
      end
    rescue => e
      warn "Request error: #{e.message}"
    ensure
      sock.close rescue nil
    end
  end
end
