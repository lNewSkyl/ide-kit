require 'yaml'
require 'json'
require 'date'

root = Dir.pwd
gem_files = []
begin
  require 'bundler'
  Bundler.load.specs.each do |spec|
    dir = spec.full_gem_path
    gem_files.concat(Dir.glob(File.join(dir, '{lib,config,rails}', '**', 'locale{,s}', 'en.yml')))
  end
rescue StandardError, LoadError => e
  warn "bundler: #{e.class}: #{e.message}"
  nil
end
project_files = Dir.glob(File.join(root, 'config', 'locales', '**', '*.yml')).sort

load = lambda do |path|
  data = YAML.safe_load(File.read(path), permitted_classes: [Symbol, Date, Time], aliases: true)
  data.is_a?(Hash) ? data : {}
rescue StandardError => e
  warn "#{path}: #{e.message}"
  {}
end

out = { gems: gem_files.uniq.to_h { |f| [f, load.call(f)] }, project: project_files.to_h { |f| [f, load.call(f)] } }
puts JSON.generate(out)
