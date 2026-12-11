module.exports = ({ config }) => {
  const runNumber = process.env.TRICOLIS_ANDROID_RUN_NUMBER
  if (!runNumber) return config

  const baseVersionCode = Number(process.env.TRICOLIS_ANDROID_VERSION_CODE_BASE ?? config.android?.versionCode ?? 0)
  const versionCode = baseVersionCode + Number(runNumber)
  if (!Number.isInteger(versionCode) || versionCode < 1 || versionCode > 2100000000) {
    throw new Error('Le numéro de version Android est invalide.')
  }

  return { ...config, android: { ...config.android, versionCode } }
}
