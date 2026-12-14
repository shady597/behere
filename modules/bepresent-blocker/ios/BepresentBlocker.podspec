require 'json'

package = JSON.parse(File.read(File.join(__dir__, 'package.json')))

Pod::Spec.new do |s|
  s.name           = 'BepresentBlocker'
  s.version        = package['version']
  s.summary        = 'BeHere screen-time blocker (FamilyControls/ManagedSettings/DeviceActivity)'
  s.description    = 'Local Expo module that shields selected apps/categories during BeHere focus and Beast Mode sessions on iOS.'
  s.author         = 'BeHere'
  s.license        = 'MIT'
  s.platforms      = { :ios => '16.4' }
  s.source_files   = '**/*.swift'
  s.swift_version  = '5.9'
  s.dependency     'ExpoModulesCore'
end
