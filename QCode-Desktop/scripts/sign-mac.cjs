const { signAsync } = require("@electron/osx-sign");

module.exports = async function sign(options) {
  if (options.identity) {
    return signAsync(options);
  }

  // electron-builder 25 needs an explicit signer for builds without a developer certificate.
  return signAsync({
    ...options,
    identity: "-",
    preAutoEntitlements: false,
    optionsForFile: (file) => ({
      ...options.optionsForFile(file),
      timestamp: "none"
    })
  });
};
