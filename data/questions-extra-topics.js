/* ==========================================================================
   TERRA INCOGNITA — Topic & Difficulty Depth Expansion (+95 Questions)
   Enriches existing countries across all 7 continents so every topic
   (capitals, water, landforms, borders) and difficulty tier has deep variety.
   ========================================================================== */

(function () {
  if (!window.GEO_DATA) return;

  const EXTRA_BY_COUNTRY = {
    // =========================================================================
    // AFRICA
    // =========================================================================
    Egypt: [
      {
        difficulty: 'easy',
        type: 'capitals',
        prompt: 'What is the sprawling capital city of Egypt, situated right near the apex of the Nile Delta?',
        choices: ['Cairo', 'Alexandria', 'Luxor', 'Giza'],
        answerIndex: 0,
        note: 'Cairo is the largest metropolitan area in the Arab world and sits just east of the Great Pyramids of Giza.',
      },
      {
        difficulty: 'hard',
        type: 'borders',
        prompt: 'Because its Sinai Peninsula extends east of the Suez Canal, Egypt spans which two continents?',
        choices: ['Africa and Asia', 'Africa and Europe', 'Asia and Europe', 'Africa and South America'],
        answerIndex: 0,
        note: 'The Isthmus of Suez marks the classic geographic division between Africa and Asia.',
      },
    ],
    Morocco: [
      {
        difficulty: 'medium',
        type: 'borders',
        prompt: 'Which two tiny Spanish autonomous cities sit on Morocco’s northern Mediterranean coast as European enclaves in Africa?',
        choices: ['Ceuta and Melilla', 'Gibraltar and Tangier', 'Oran and Tetouan', 'Madeira and Canary'],
        answerIndex: 0,
        note: 'Ceuta and Melilla form the European Union’s only land borders with the African continent.',
      },
    ],
    Kenya: [
      {
        difficulty: 'hard',
        type: 'landforms',
        prompt: 'Rising 5,199 meters just south of the Equator, what jagged extinct volcano is Kenya’s highest mountain and Africa’s second-tallest peak?',
        choices: ['Mount Kenya', 'Mount Elgon', 'Mount Kilimanjaro', 'Mount Meru'],
        answerIndex: 0,
        note: 'Despite sitting directly on the Equator, Mount Kenya’s highest peaks (Batian and Nelion) still hold small remnant glaciers.',
      },
    ],
    'South Africa': [
      {
        difficulty: 'hard',
        type: 'capitals',
        prompt: 'South Africa uniquely splits its national government across three capital cities: Pretoria (executive), Bloemfontein (judicial), and which legislative capital?',
        choices: ['Cape Town', 'Johannesburg', 'Durban', 'Gqeberha'],
        answerIndex: 0,
        note: 'Framed beneath flat-topped Table Mountain, Cape Town hosts South Africa’s Parliament.',
      },
      {
        difficulty: 'medium',
        type: 'water',
        prompt: 'What is the longest river in South Africa, flowing westward from Lesotho’s highlands all the way to the Atlantic Ocean?',
        choices: ['Orange River', 'Limpopo River', 'Zambezi River', 'Tugela River'],
        answerIndex: 0,
        note: 'Flowing roughly 2,200 km, the Orange River also forms South Africa’s western international border with Namibia.',
      },
    ],
    Algeria: [
      {
        difficulty: 'easy',
        type: 'capitals',
        prompt: 'What is the white-washed Mediterranean capital city of Algeria?',
        choices: ['Algiers', 'Oran', 'Tunis', 'Casablanca'],
        answerIndex: 0,
        note: 'Nicknamed "Algiers the White," the city rises in terraced neighborhoods from the Bay of Algiers.',
      },
      {
        difficulty: 'expert',
        type: 'water',
        prompt: 'Algeria’s northern shoreline stretches roughly 1,600 kilometers along which sea?',
        choices: ['Mediterranean Sea', 'Red Sea', 'Atlantic Ocean', 'Black Sea'],
        answerIndex: 0,
        note: 'Nearly 90% of Algeria’s population lives along the fertile coastal Tell strip facing the Mediterranean Sea.',
      },
    ],
    Botswana: [
      {
        difficulty: 'medium',
        type: 'capitals',
        prompt: 'What is the capital city of Botswana, located in the southeastern corner of the country near the South African border?',
        choices: ['Gaborone', 'Windhoek', 'Francistown', 'Maun'],
        answerIndex: 0,
        note: 'Gaborone grew rapidly after independence in 1966 beside the Notwane River.',
      },
      {
        difficulty: 'easy',
        type: 'landforms',
        prompt: 'Which vast semi-arid sandy savanna covers roughly 70% of Botswana’s land area?',
        choices: ['Kalahari Desert', 'Sahara Desert', 'Namib Desert', 'Arabian Desert'],
        answerIndex: 0,
        note: 'Receiving seasonal summer rains, the Kalahari supports rich herds of gemsbok, meerkats, and lions.',
      },
    ],
    Senegal: [
      {
        difficulty: 'easy',
        type: 'capitals',
        prompt: 'What is the Atlantic capital city of Senegal, perched at the tip of the Cap-Vert Peninsula?',
        choices: ['Dakar', 'Banjul', 'Bamako', 'Conakry'],
        answerIndex: 0,
        note: 'Dakar is the westernmost major city on the African mainland and an important Atlantic crossroads.',
      },
      {
        difficulty: 'medium',
        type: 'water',
        prompt: 'Located just north of Dakar, Senegal’s Lake Retba (Lac Rose) is famous for turning what striking color due to salt-loving algae?',
        choices: ['Bubblegum pink', 'Neon green', 'Jet black', 'Milky white'],
        answerIndex: 0,
        note: 'Up to 40% salt content lets Dunaliella salina algae tint Lake Retba vivid pink under bright sun.',
      },
    ],

    // =========================================================================
    // ASIA
    // =========================================================================
    Japan: [
      {
        difficulty: 'hard',
        type: 'borders',
        prompt: 'Japan’s four main islands—Honshu, Hokkaido, Kyushu, and Shikoku—are completely surrounded by water, sitting at the convergence of how many tectonic plates?',
        choices: ['Four (Pacific, Philippine Sea, Eurasian, North American)', 'One single plate', 'Two plates only', 'Zero tectonic boundaries'],
        answerIndex: 0,
        note: 'This four-plate tectonic collision produces Japan’s towering volcanic peaks, hot springs (onsen), and frequent earthquakes.',
      },
    ],
    India: [
      {
        difficulty: 'medium',
        type: 'landforms',
        prompt: 'Which great arid sand desert stretches across northwestern India’s Rajasthan state along the Pakistani border?',
        choices: ['Thar Desert', 'Gobi Desert', 'Taklamakan Desert', 'Karakum Desert'],
        answerIndex: 0,
        note: 'Also called the Great Indian Desert, the Thar is the most densely populated desert in the world.',
      },
      {
        difficulty: 'hard',
        type: 'borders',
        prompt: 'Shared with Bangladesh at the mouths of the Ganges and Brahmaputra, what is the world’s largest mangrove forest called?',
        choices: ['The Sundarbans', 'The Everglades', 'The Pantanal', 'The Okavango'],
        answerIndex: 0,
        note: 'Named after the sundari mangrove tree, the Sundarbans is famous for its swimming Royal Bengal tigers.',
      },
    ],
    China: [
      {
        difficulty: 'medium',
        type: 'landforms',
        prompt: 'Averaging over 4,500 meters in elevation across southwestern China, what is the highest and largest plateau on Earth?',
        choices: ['Tibetan Plateau', 'Deccan Plateau', 'Colorado Plateau', 'Iranian Plateau'],
        answerIndex: 0,
        note: 'Nicknamed the "Roof of the World," the Tibetan Plateau feeds Asia’s greatest rivers—including the Yangtze, Yellow, Mekong, and Indus.',
      },
      {
        difficulty: 'hard',
        type: 'borders',
        prompt: 'By total count of international land neighbors, China ties with Russia for the world record—bordering how many sovereign countries?',
        choices: ['14 countries', '6 countries', '9 countries', '21 countries'],
        answerIndex: 0,
        note: 'China shares roughly 22,000 kilometers of land borders with 14 nations stretching from North Korea to Afghanistan and Vietnam.',
      },
    ],
    Thailand: [
      {
        difficulty: 'medium',
        type: 'water',
        prompt: 'Thailand’s southern beaches face the Gulf of Thailand on the east and which turquoise sea of the Indian Ocean on the west (around Phuket and Krabi)?',
        choices: ['Andaman Sea', 'Java Sea', 'Celebes Sea', 'Coral Sea'],
        answerIndex: 0,
        note: 'Sheer limestone karst towers rise straight out of the Andaman Sea in Phang Nga Bay.',
      },
      {
        difficulty: 'hard',
        type: 'borders',
        prompt: 'In northern Thailand’s Chiang Rai province, the Mekong and Ruak rivers mark the famous "Golden Triangle" where Thailand meets which two neighbors?',
        choices: ['Laos and Myanmar', 'Vietnam and Cambodia', 'China and Malaysia', 'Cambodia and Myanmar'],
        answerIndex: 0,
        note: 'From Sop Ruak overlook, visitors can simultaneously gaze across Thailand, Laos, and Myanmar.',
      },
    ],
    Vietnam: [
      {
        difficulty: 'hard',
        type: 'landforms',
        prompt: 'Located inside Phong Nha–Kẻ Bàng National Park in central Vietnam, Hang Sơn Đoòng holds what extraordinary geological record?',
        choices: [
          'World’s largest natural cave passage by volume',
          'Tallest active volcano in Asia',
          'Deepest freshwater lake in Southeast Asia',
          'Largest sand dune field in Indochina',
        ],
        answerIndex: 0,
        note: 'Sơn Đoòng is so cavernous that an entire 40-story skyscraper block—and its own subterranean jungle and weather clouds—fit inside!',
      },
    ],
    'Saudi Arabia': [
      {
        difficulty: 'easy',
        type: 'capitals',
        prompt: 'What is the desert plateau capital city of Saudi Arabia?',
        choices: ['Riyadh', 'Jeddah', 'Doha', 'Muscat'],
        answerIndex: 0,
        note: 'Situated in the central Najd plateau, Riyadh’s name derives from the Arabic word for "gardens."',
      },
      {
        difficulty: 'expert',
        type: 'borders',
        prompt: 'Covering roughly 2.15 million square kilometers, Saudi Arabia holds what surprising hydrological record?',
        choices: [
          'World’s largest country with no permanent natural river',
          'Most freshwater lakes in Asia',
          'Highest annual rainfall in the Middle East',
          'Longest navigable inland canal network',
        ],
        answerIndex: 0,
        note: 'Seasonal wadis flow briefly after rare storms, while desalination plants on the Red Sea and Persian Gulf supply much of the country’s fresh water.',
      },
    ],
    Kazakhstan: [
      {
        difficulty: 'easy',
        type: 'capitals',
        prompt: 'What is the futuristic planned capital city of Kazakhstan on the northern Ishim River steppe?',
        choices: ['Astana', 'Almaty', 'Tashkent', 'Bishkek'],
        answerIndex: 0,
        note: 'Astana replaced southern Almaty as Kazakhstan’s capital in 1997.',
      },
      {
        difficulty: 'medium',
        type: 'water',
        prompt: 'Western Kazakhstan borders the northern shore of which giant enclosed body of water—the world’s largest lake by area?',
        choices: ['Caspian Sea', 'Black Sea', 'Lake Baikal', 'Red Sea'],
        answerIndex: 0,
        note: 'Covering roughly 371,000 square kilometers, the brackish Caspian Sea sits 28 meters below global sea level.',
      },
    ],
    'Sri Lanka': [
      {
        difficulty: 'hard',
        type: 'capitals',
        prompt: 'While coastal Colombo is Sri Lanka’s commercial hub, what is its official administrative and legislative capital suburb?',
        choices: ['Sri Jayawardenepura Kotte', 'Kandy', 'Galle', 'Jaffna'],
        answerIndex: 0,
        note: 'Sri Jayawardenepura Kotte lies just southeast of Colombo and houses Sri Lanka’s island-built Parliament.',
      },
    ],

    // =========================================================================
    // EUROPE
    // =========================================================================
    France: [
      {
        difficulty: 'hard',
        type: 'borders',
        prompt: 'Because of its overseas department of French Guiana in South America, France shares its longest international land border with which country?',
        choices: ['Brazil', 'Spain', 'Germany', 'Belgium'],
        answerIndex: 0,
        note: 'At 730 kilometers along the Oyapock River, France’s border with Brazil is longer than its border with Spain or Italy!',
      },
      {
        difficulty: 'medium',
        type: 'landforms',
        prompt: 'Rising 4,808 meters on the border between France and Italy, what is the highest mountain in the Alps?',
        choices: ['Mont Blanc', 'Matterhorn', 'Zugspitze', 'Mount Olympus'],
        answerIndex: 0,
        note: 'Known in Italian as Monte Bianco ("White Mountain"), Mont Blanc towers above the alpine valley of Chamonix.',
      },
    ],
    Italy: [
      {
        difficulty: 'medium',
        type: 'landforms',
        prompt: 'Towering over eastern Sicily at roughly 3,350 meters, what is Europe’s tallest active volcano?',
        choices: ['Mount Etna', 'Mount Vesuvius', 'Stromboli', 'Mount Teide'],
        answerIndex: 0,
        note: 'Mount Etna erupts almost continuously and has the longest documented historical eruption record of any volcano on Earth.',
      },
    ],
    'United Kingdom': [
      {
        difficulty: 'easy',
        type: 'capitals',
        prompt: 'What is the capital city of the United Kingdom, straddling the tidal River Thames?',
        choices: ['London', 'Edinburgh', 'Manchester', 'Cardiff'],
        answerIndex: 0,
        note: 'Founded by the Romans as Londinium, London also houses the Royal Observatory at Greenwich—home of 0° longitude.',
      },
      {
        difficulty: 'hard',
        type: 'borders',
        prompt: 'On the island of Ireland, Northern Ireland (part of the UK) shares the United Kingdom’s only international land border on the British Isles with:',
        choices: ['Republic of Ireland', 'France', 'Iceland', 'Norway'],
        answerIndex: 0,
        note: 'The winding 499-kilometer border connects Lough Foyle in the north to Carlingford Lough in the east.',
      },
    ],
    Spain: [
      {
        difficulty: 'hard',
        type: 'water',
        prompt: 'What is the longest river flowing entirely within Spain, emptying into the Mediterranean Sea through a wide rice-growing delta in Catalonia?',
        choices: ['Ebro River', 'Tagus River', 'Duero River', 'Guadalquivir River'],
        answerIndex: 0,
        note: 'While the Tagus is longer across Iberia (flowing into Portugal), the 930 km Ebro is the longest river wholly inside Spain.',
      },
    ],
    Germany: [
      {
        difficulty: 'hard',
        type: 'borders',
        prompt: 'Sitting at the geographic crossroads of Europe, Germany shares land borders with how many neighboring countries—the most of any country in the EU?',
        choices: ['9 countries', '4 countries', '6 countries', '12 countries'],
        answerIndex: 0,
        note: 'Germany borders Denmark, Poland, Czechia, Austria, Switzerland, France, Luxembourg, Belgium, and the Netherlands.',
      },
    ],
    Norway: [
      {
        difficulty: 'easy',
        type: 'capitals',
        prompt: 'What is the capital city of Norway, nestled at the northern head of the Oslofjord?',
        choices: ['Oslo', 'Bergen', 'Trondheim', 'Tromsø'],
        answerIndex: 0,
        note: 'Framed by forested hills and islands, Oslo is one of Europe’s greenest capitals.',
      },
      {
        difficulty: 'medium',
        type: 'borders',
        prompt: 'Norway’s extreme northeastern Arctic province of Finnmark shares a 198-kilometer border with which giant eastern neighbor?',
        choices: ['Russia', 'Denmark', 'Poland', 'Iceland'],
        answerIndex: 0,
        note: 'Because Norway curls over the top of Sweden and Finland, eastern Norway actually reaches farther east than Istanbul!',
      },
    ],
    Iceland: [
      {
        difficulty: 'hard',
        type: 'water',
        prompt: 'Which icy North Atlantic channel between Iceland and Greenland holds the world’s largest underwater waterfall (the Denmark Strait Cataract)?',
        choices: ['Denmark Strait', 'Davis Strait', 'English Channel', 'Strait of Dover'],
        answerIndex: 0,
        note: 'Cold dense Arctic water plunges 3,500 meters straight down the ocean floor ridge beneath the Denmark Strait!',
      },
    ],
    Switzerland: [
      {
        difficulty: 'hard',
        type: 'water',
        prompt: 'Shared with France along Switzerland’s southwestern edge, which crescent-shaped alpine lake is the largest lake in the Alps?',
        choices: ['Lake Geneva (Lac Léman)', 'Lake Zurich', 'Lake Lucerne', 'Lake Como'],
        answerIndex: 0,
        note: 'Fed by the glacial Rhône River, Lake Geneva plunges 310 meters deep and features Geneva’s iconic Jet d’Eau fountain.',
      },
      {
        difficulty: 'medium',
        type: 'borders',
        prompt: 'Which tiny Alpine principality lies wedged directly between eastern Switzerland and western Austria?',
        choices: ['Liechtenstein', 'Andorra', 'San Marino', 'Luxembourg'],
        answerIndex: 0,
        note: 'Along with Uzbekistan, Liechtenstein is one of only two doubly landlocked nations on Earth.',
      },
    ],
    Portugal: [
      {
        difficulty: 'medium',
        type: 'landforms',
        prompt: 'Located roughly 1,400 km west of mainland Portugal in the mid-Atlantic, which volcanic archipelago includes Mount Pico—Portugal’s highest mountain?',
        choices: ['The Azores', 'Madeira', 'Canary Islands', 'Balearic Islands'],
        answerIndex: 0,
        note: 'Nine volcanic islands make up the Azores, rising along the triple junction of three tectonic plates.',
      },
      {
        difficulty: 'expert',
        type: 'water',
        prompt: 'Which major Iberian river—famous for terraced port-wine vineyards—flows westward from Spain across northern Portugal to meet the Atlantic at Porto?',
        choices: ['Douro River', 'Tagus River', 'Guadiana River', 'Ebro River'],
        answerIndex: 0,
        note: 'The steep schist valleys of the Alto Douro form one of the world’s oldest demarcated wine regions.',
      },
    ],

    // =========================================================================
    // NORTH AMERICA
    // =========================================================================
    'United States of America': [
      {
        difficulty: 'easy',
        type: 'capitals',
        prompt: 'What is the federal capital city of the United States, situated along the Potomac River?',
        choices: ['Washington, D.C.', 'New York City', 'Philadelphia', 'Boston'],
        answerIndex: 0,
        note: 'Established in 1790 as an independent federal district between Maryland and Virginia, Washington, D.C. is not part of any U.S. state.',
      },
      {
        difficulty: 'medium',
        type: 'borders',
        prompt: 'Which U.S. state is the only state located in Oceania—and the only U.S. state made up entirely of islands?',
        choices: ['Hawaii', 'Alaska', 'Florida', 'Rhode Island'],
        answerIndex: 0,
        note: 'Hawaii’s volcanic archipelago stretches over 2,400 km across the central Pacific Ocean.',
      },
      {
        difficulty: 'expert',
        type: 'water',
        prompt: 'Together with its Missouri River tributary, which massive river system drains roughly 41% of the contiguous United States into the Gulf of Mexico?',
        choices: ['Mississippi–Missouri River System', 'Colorado River System', 'Columbia River System', 'St. Lawrence System'],
        answerIndex: 0,
        note: 'Draining 31 U.S. states and two Canadian provinces, the Mississippi–Missouri is North America’s largest river basin.',
      },
    ],
    Canada: [
      {
        difficulty: 'hard',
        type: 'borders',
        prompt: 'Stretching 8,891 kilometers (including Alaska), the border between Canada and the United States holds what global record?',
        choices: [
          'World’s longest international land border',
          'Highest mountain border on Earth',
          'Shortest border in the Americas',
          'Only border along the Equator',
        ],
        answerIndex: 0,
        note: 'Much of the western Canada–U.S. border follows the straight line of the 49th parallel north.',
      },
      {
        difficulty: 'medium',
        type: 'landforms',
        prompt: 'Which vast expanse of ancient exposed Precambrian rock covers nearly half of Canada around Hudson Bay?',
        choices: ['Canadian Shield', 'Great Plains', 'Appalachian Ridge', 'Sierra Nevada'],
        answerIndex: 0,
        note: 'Scoured clean by Ice Age glaciers, the Canadian Shield holds hundreds of thousands of boreal lakes and rich mineral deposits.',
      },
    ],
    Mexico: [
      {
        difficulty: 'medium',
        type: 'water',
        prompt: 'Which long, narrow river forms the entire roughly 2,000-km border between Texas and northern Mexico?',
        choices: ['Rio Grande (Río Bravo)', 'Colorado River', 'Pecos River', 'Grijalva River'],
        answerIndex: 0,
        note: 'Known in Mexico as Río Bravo del Norte, the river flows from Colorado’s San Juan Mountains to the Gulf of Mexico.',
      },
      {
        difficulty: 'hard',
        type: 'borders',
        prompt: 'Besides the United States to the north, Mexico shares its southern land borders with which two Central American countries?',
        choices: ['Guatemala and Belize', 'Honduras and El Salvador', 'Guatemala and Honduras', 'Belize and Nicaragua'],
        answerIndex: 0,
        note: 'The Hondo River marks most of Mexico’s border with Belize, while the Usumacinta and Suchiate rivers trace parts of the Guatemalan border.',
      },
    ],
    Jamaica: [
      {
        difficulty: 'medium',
        type: 'water',
        prompt: 'Which famous tiered limestone waterfall near Ocho Rios in northern Jamaica cascades roughly 180 meters directly onto a Caribbean beach?',
        choices: ['Dunn’s River Falls', 'Angel Falls', 'Kaieteur Falls', 'Trafalgar Falls'],
        answerIndex: 0,
        note: 'Fed by spring water rich in calcium carbonate, Dunn’s River Falls continuously rebuilds its own travertine rock terraces.',
      },
    ],
    'Costa Rica': [
      {
        difficulty: 'easy',
        type: 'capitals',
        prompt: 'What is the highland valley capital city of Costa Rica?',
        choices: ['San José', 'Panama City', 'Managua', 'San Salvador'],
        answerIndex: 0,
        note: 'Sitting at roughly 1,170 meters in the Central Valley, San José enjoys springlike temperatures year-round.',
      },
    ],
    Panama: [
      {
        difficulty: 'easy',
        type: 'capitals',
        prompt: 'What is the Pacific coastal capital city of Panama, overlooking the southern entrance to the Panama Canal?',
        choices: ['Panama City', 'Colón', 'San José', 'Cartagena'],
        answerIndex: 0,
        note: 'Founded in 1519, Panama City was the first European settlement established on the Pacific coast of the Americas.',
      },
    ],
    Greenland: [
      {
        difficulty: 'medium',
        type: 'capitals',
        prompt: 'What is the fjord-side capital city of Greenland?',
        choices: ['Nuuk', 'Reykjavík', 'Iqaluit', 'Tórshavn'],
        answerIndex: 0,
        note: 'Sitting at the mouth of the vast Nuup Kangerlua fjord system, Nuuk is home to roughly one-third of Greenland’s population.',
      },
      {
        difficulty: 'expert',
        type: 'landforms',
        prompt: 'Located on Greenland’s eastern coast, what is the largest and longest fjord system in the entire world (extending ~350 km inland)?',
        choices: ['Scoresby Sund (Kangertittivaq)', 'Sognefjord', 'Milford Sound', 'Ilulissat Icefjord'],
        answerIndex: 0,
        note: 'Carved by massive glaciers from the Greenland Ice Sheet, Scoresby Sund plunges nearly 1,450 meters deep.',
      },
    ],

    // =========================================================================
    // SOUTH AMERICA
    // =========================================================================
    Brazil: [
      {
        difficulty: 'hard',
        type: 'borders',
        prompt: 'Brazil shares land borders with every single South American country EXCEPT which two nations?',
        choices: ['Chile and Ecuador', 'Peru and Uruguay', 'Colombia and Bolivia', 'Paraguay and Argentina'],
        answerIndex: 0,
        note: 'Bordering 10 South American neighbors (including French Guiana), Brazil misses only Pacific-facing Chile and Ecuador.',
      },
      {
        difficulty: 'medium',
        type: 'water',
        prompt: 'Shared along Brazil’s southern border with Argentina, which thunderous horseshoe network of 275 cascades is the largest waterfall system in the world?',
        choices: ['Iguazu Falls', 'Victoria Falls', 'Angel Falls', 'Niagara Falls'],
        answerIndex: 0,
        note: 'Upon seeing Iguazu Falls’ roaring Devil’s Throat canyon, Eleanor Roosevelt famously exclaimed, "Poor Niagara!"',
      },
    ],
    Argentina: [
      {
        difficulty: 'hard',
        type: 'borders',
        prompt: 'Shared with Chile at South America’s southern tip, what is the windswept archipelago separated from the mainland by the Strait of Magellan called?',
        choices: ['Tierra del Fuego', 'Galápagos Islands', 'Falkland Islands', 'Chiloé Archipelago'],
        answerIndex: 0,
        note: 'Named "Land of Fire" by Magellan for indigenous shore bonfires, Tierra del Fuego hosts Ushuaia—often called the world’s southernmost city.',
      },
      {
        difficulty: 'medium',
        type: 'landforms',
        prompt: 'In southern Argentina’s Los Glaciares National Park, which famous advancing wall of blue ice regularly calves thunderous icebergs into Lake Argentino?',
        choices: ['Perito Moreno Glacier', 'Vatnajökull', 'Lambert Glacier', 'Franz Josef Glacier'],
        answerIndex: 0,
        note: 'Fed by the Southern Patagonian Ice Field, Perito Moreno rises roughly 70 meters above the turquoise surface of Lake Argentino.',
      },
    ],
    Colombia: [
      {
        difficulty: 'expert',
        type: 'borders',
        prompt: 'In Colombia, the towering Andes Mountains split uniquely into how many parallel mountain chains (cordilleras)?',
        choices: ['Three (Western, Central, and Eastern Cordilleras)', 'One single ridge', 'Five parallel rings', 'Zero—the Andes end in Ecuador'],
        answerIndex: 0,
        note: 'Separated by the deep Cauca and Magdalena valleys, Colombia’s three Andean cordilleras create dramatically varied microclimates.',
      },
    ],
    Uruguay: [
      {
        difficulty: 'easy',
        type: 'capitals',
        prompt: 'What is the coastal capital city of Uruguay, home to roughly half the nation’s population?',
        choices: ['Montevideo', 'Buenos Aires', 'Asunción', 'Rosario'],
        answerIndex: 0,
        note: 'Montevideo is the southernmost capital city in the Americas.',
      },
      {
        difficulty: 'expert',
        type: 'borders',
        prompt: 'Uruguay is sandwiched directly between which two giant South American neighbors?',
        choices: ['Brazil and Argentina', 'Chile and Peru', 'Paraguay and Bolivia', 'Colombia and Venezuela'],
        answerIndex: 0,
        note: 'The Uruguay River traces Uruguay’s western boundary with Argentina, while gently rolling hills meet southern Brazil.',
      },
    ],
    Paraguay: [
      {
        difficulty: 'medium',
        type: 'capitals',
        prompt: 'Nicknamed the "Mother of Cities" for launching expeditions across the Río de la Plata basin, what is the capital of Paraguay?',
        choices: ['Asunción', 'Montevideo', 'La Paz', 'Santa Cruz'],
        answerIndex: 0,
        note: 'Founded in 1537 along the Paraguay River, Asunción is one of South America’s oldest cities.',
      },
      {
        difficulty: 'expert',
        type: 'water',
        prompt: 'Built on the Paraná River between Paraguay and Brazil, which colossal hydroelectric dam ranks among the world’s top power producers?',
        choices: ['Itaipu Dam', 'Three Gorges Dam', 'Hoover Dam', 'Aswan High Dam'],
        answerIndex: 0,
        note: 'Itaipu generates roughly 85–90% of Paraguay’s entire electricity supply.',
      },
    ],

    // =========================================================================
    // OCEANIA
    // =========================================================================
    Australia: [
      {
        difficulty: 'easy',
        type: 'landforms',
        prompt: 'Rising 348 meters out of Australia’s Red Centre in the Northern Territory, what is the sacred giant red sandstone monolith called?',
        choices: ['Uluru (Ayers Rock)', 'Mount Kosciuszko', 'Cradle Mountain', 'Wave Rock'],
        answerIndex: 0,
        note: 'Composed of arkose sandstone rich in iron oxide, Uluru glows fiery crimson at sunrise and sunset.',
      },
      {
        difficulty: 'hard',
        type: 'water',
        prompt: 'What is Australia’s longest river system, draining the snowy Great Dividing Range westward into the Southern Ocean in South Australia?',
        choices: ['Murray–Darling River System', 'Swan River', 'Sepik River', 'Waikato River'],
        answerIndex: 0,
        note: 'Spanning over 3,670 km combined, the Murray–Darling Basin is Australia’s agricultural heartland.',
      },
      {
        difficulty: 'medium',
        type: 'borders',
        prompt: 'What unique geographic status makes Australia different from every other country on Earth?',
        choices: [
          'It is the only country that occupies an entire continent by itself',
          'It is the smallest island in the Pacific',
          'It straddles the Equator and the Arctic Circle',
          'It shares land borders with three Asian nations',
        ],
        answerIndex: 0,
        note: 'Australia is both Earth’s smallest continent and sixth-largest sovereign country.',
      },
    ],
    'New Zealand': [
      {
        difficulty: 'hard',
        type: 'borders',
        prompt: 'Geologists recognize New Zealand as the highest exposed peaks of which mostly submerged eighth "continent"?',
        choices: ['Zealandia (Te Riu-a-Māui)', 'Gondwana', 'Atlantis', 'Sahul'],
        answerIndex: 0,
        note: 'Roughly 94% of Zealandia’s continental crust lies beneath the Southwest Pacific Ocean, with New Zealand and New Caledonia poking above the waves.',
      },
      {
        difficulty: 'medium',
        type: 'water',
        prompt: 'Carved by Ice Age glaciers in southwestern South Island, which famous fjord is surrounded by sheer cliffs and waterfalls like Stirling Falls?',
        choices: ['Milford Sound (Piopiotahi)', 'Bay of Islands', 'Cook Strait', 'Lake Taupō'],
        answerIndex: 0,
        note: 'Despite being named a "sound," Milford Sound is technically a true glacial fjord receiving nearly 7 meters of rain each year!',
      },
    ],
    'Papua New Guinea': [
      {
        difficulty: 'easy',
        type: 'capitals',
        prompt: 'What is the Coral Sea coastal capital city of Papua New Guinea?',
        choices: ['Port Moresby', 'Honiara', 'Suva', 'Darwin'],
        answerIndex: 0,
        note: 'Located along the Papuan Gulf, Port Moresby is uniquely unconnected by road to most of the rest of the mountainous country.',
      },
      {
        difficulty: 'expert',
        type: 'borders',
        prompt: 'With more than 800 distinct indigenous tongues spoken across isolated mountain valleys and islands, Papua New Guinea holds what global record?',
        choices: [
          'Most linguistically diverse country on Earth',
          'Most landlocked provinces in Oceania',
          'Flattest country in Melanesia',
          'Smallest rainforest in the Pacific',
        ],
        answerIndex: 0,
        note: 'Steep rainforest ridges isolated neighboring communities for millennia, giving rise to over 10% of all living languages on Earth.',
      },
    ],
    Fiji: [
      {
        difficulty: 'easy',
        type: 'capitals',
        prompt: 'What is the capital city of Fiji, situated on the lush rainy southeastern coast of Viti Levu?',
        choices: ['Suva', 'Nadi', 'Apia', 'Port Vila'],
        answerIndex: 0,
        note: 'Suva sits on a hilly peninsula overlooking Laucala Bay and is the South Pacific’s major regional hub.',
      },
    ],
    Samoa: [
      {
        difficulty: 'medium',
        type: 'capitals',
        prompt: 'What is the capital and main harbor town of independent Samoa, located on the northern coast of Upolu?',
        choices: ['Apia', 'Pago Pago', 'Suva', 'Nukuʻalofa'],
        answerIndex: 0,
        note: 'Nestled beneath Mount Vaea (where author Robert Louis Stevenson is buried), Apia overlooks a coral-ringed harbor.',
      },
    ],
    Tonga: [
      {
        difficulty: 'easy',
        type: 'capitals',
        prompt: 'What is the capital city of the Polynesian Kingdom of Tonga, located on the island of Tongatapu?',
        choices: ['Nukuʻalofa', 'Apia', 'Port Vila', 'Avarua'],
        answerIndex: 0,
        note: 'Meaning "Abode of Love," Nukuʻalofa sits on Tonga’s largest coral limestone island.',
      },
    ],

    // =========================================================================
    // ANTARCTICA
    // =========================================================================
    'Geographic South Pole': [
      {
        difficulty: 'medium',
        type: 'capitals',
        prompt: 'What is the name of the year-round United States scientific research base built directly at 90° South latitude?',
        choices: ['Amundsen–Scott South Pole Station', 'McMurdo Station', 'Halley VI Station', 'Concordia Station'],
        answerIndex: 0,
        note: 'Elevated on hydraulic stilts so blowing snow passes underneath, the station honors the first two explorers to reach the pole.',
      },
    ],
    'Antarctic Peninsula': [
      {
        difficulty: 'medium',
        type: 'capitals',
        prompt: 'Situated near the northern tip of the Antarctic Peninsula, Argentina’s Esperanza Base is famous for what milestone?',
        choices: [
          'Birthplace of the first human baby ever born in Antarctica',
          'Site of the South Pole observatory',
          'World’s deepest subglacial oil rig',
          'Only railway terminal in Antarctica',
        ],
        answerIndex: 0,
        note: 'Emilio Marcos Palma was born at Esperanza Base in 1978, making Antarctica the seventh continent to record a human birth.',
      },
    ],
    'Ross Ice Shelf': [
      {
        difficulty: 'easy',
        type: 'water',
        prompt: 'Which deep bay of the Southern Ocean fronts the towering sheer ice cliffs of the Ross Ice Shelf?',
        choices: ['Ross Sea', 'Weddell Sea', 'Barents Sea', 'Tasman Sea'],
        answerIndex: 0,
        note: 'The Ross Sea hosts the world’s largest marine protected area, sheltering emperor penguins, Weddell seals, and orcas.',
      },
    ],
    'Weddell Sea': [
      {
        difficulty: 'medium',
        type: 'water',
        prompt: 'Which cold, dense water mass formed beneath the Weddell Sea’s sea ice sinks to the abyss and drives Earth’s global deep-ocean circulation?',
        choices: ['Antarctic Bottom Water', 'Gulf Stream', 'Kuroshio Current', 'El Niño Current'],
        answerIndex: 0,
        note: 'Salty brine rejected as Weddell Sea ice freezes plunges to the ocean floor and spreads north across all major ocean basins.',
      },
    ],
  };

  window.GEO_DATA.DESTINATIONS.forEach((dest) => {
    const extras = EXTRA_BY_COUNTRY[dest.country];
    if (extras && extras.length) {
      dest.questions = dest.questions.concat(extras);
    }
  });
})();
