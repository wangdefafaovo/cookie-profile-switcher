// Minimal Firefox helper used by the options page.
// Replaces the original multi-browser shim; only these APIs are needed.

var extension = {};

extension.getExtensionVersion = function() {
  return browser.runtime.getManifest().version;
};

extension.getResourceURL = function(file) {
  return browser.runtime.getURL(file);
};
