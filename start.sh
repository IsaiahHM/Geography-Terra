#!/bin/zsh
cd "$(dirname "$0")"
exec ruby server.rb "${1:-8092}"
