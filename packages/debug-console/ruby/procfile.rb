# frozen_string_literal: true

# Loaded through RUBYOPT into everything that a Procfile starts. The first Ruby process under each chosen name waits
# for the debugger on a socket of its own; commands which that process starts later are left alone.
name = ENV['PS'].to_s[/\A[\w-]+/]
owner = ENV['IDE_KIT_DEBUG_PID']
chosen = ENV['IDE_KIT_DEBUG_NAMES'].to_s.split(',')
if name && (chosen.empty? || chosen.include?(name)) && [nil, Process.pid.to_s].include?(owner)
  ENV['IDE_KIT_DEBUG_PID'] = Process.pid.to_s
  # By its path, as rdbg does: Bundler hides a gem that is not in the Gemfile.
  gems = Gem.path.flat_map { |path| Dir[File.join(path, 'gems/debug-[0-9]*')] }
  newest = gems.max_by { |path| Gem::Version.new(File.basename(path).delete_prefix('debug-')) }
  if newest
    ENV['RUBY_DEBUG_SOCK_PATH'] = File.join(ENV['IDE_KIT_DEBUG_DIR'], "#{name}.sock")
    ENV['RUBY_DEBUG_STOP_AT_LOAD'] = 'true'
    require File.join(newest, 'lib/debug/session')
    begin
      require_relative 'evaluate'
    rescue ScriptError, StandardError => e
      warn "Breakpoints stay on during Evaluate: #{e.message}"
    end
    require File.join(newest, 'lib/debug/open')
  else
    warn "No breakpoints in #{name}: the debug gem is not installed for Ruby #{RUBY_VERSION}"
  end
end
