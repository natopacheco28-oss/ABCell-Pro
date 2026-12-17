import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type AbcellApi } from '../shared/api'

/** Ayuda interna: nunca se expone al mundo aislado del renderer. */
function invoke<T>(channel: (typeof IPC)[keyof typeof IPC], ...args: unknown[]): Promise<T> {
  return ipcRenderer.invoke(channel, ...args) as Promise<T>
}

const api: AbcellApi = {
  auth: {
    bootstrap: () => invoke(IPC.authBootstrap),
    login: (input) => invoke(IPC.authLogin, input),
    logout: () => invoke(IPC.authLogout),
    setBusinessCredentials: (input) => invoke(IPC.authSetBusinessCredentials, input),
    changeUsername: (input) => invoke(IPC.authChangeUsername, input),
    verifyMasterKey: (masterKey) => invoke(IPC.authVerifyMasterKey, masterKey),
    changeMasterKey: (input) => invoke(IPC.authChangeMasterKey, input)
  },
  security: {
    verifyMasterCode: (code) => invoke(IPC.securityVerifyCode, code),
    setMasterCode: (input) => invoke(IPC.securitySetCode, input),
    resetOrders: (input) => invoke(IPC.securityResetOrders, input),
    resetDatabase: (input) => invoke(IPC.securityResetDatabase, input),
    factoryReset: (input) => invoke(IPC.securityFactoryReset, input)
  },
  dashboard: {
    metrics: (categoria) => invoke(IPC.dashboardMetrics, categoria)
  },
  orders: {
    list: (filters) => invoke(IPC.ordersList, filters),
    get: (folio) => invoke(IPC.ordersGet, folio),
    create: (input) => invoke(IPC.ordersCreate, input),
    update: (folio, input) => invoke(IPC.ordersUpdate, folio, input),
    updateStatus: (input) => invoke(IPC.ordersUpdateStatus, input),
    remove: (folio, code) => invoke(IPC.ordersDelete, folio, code)
  },
  payments: {
    list: (folio) => invoke(IPC.paymentsList, folio),
    add: (input) => invoke(IPC.paymentsAdd, input)
  },
  clients: {
    list: (busqueda) => invoke(IPC.clientsList, busqueda),
    orders: (cliente) => invoke(IPC.clientsOrders, cliente)
  },
  services: {
    list: (activeOnly) => invoke(IPC.servicesList, activeOnly),
    create: (input) => invoke(IPC.servicesCreate, input),
    update: (id, input) => invoke(IPC.servicesUpdate, id, input),
    remove: (id, code) => invoke(IPC.servicesDelete, id, code)
  },
  locations: {
    list: (activeOnly) => invoke(IPC.locationsList, activeOnly),
    create: (input) => invoke(IPC.locationsCreate, input),
    update: (id, input) => invoke(IPC.locationsUpdate, id, input),
    remove: (id, code) => invoke(IPC.locationsDelete, id, code)
  },
  inventory: {
    list: (filters) => invoke(IPC.inventoryList, filters),
    summary: () => invoke(IPC.inventorySummary),
    create: (input) => invoke(IPC.inventoryCreate, input),
    update: (id, input) => invoke(IPC.inventoryUpdate, id, input),
    adjustStock: (id, delta) => invoke(IPC.inventoryAdjustStock, id, delta),
    remove: (id) => invoke(IPC.inventoryDelete, id)
  },
  finance: {
    report: () => invoke(IPC.financeReport),
    payments: (filters) => invoke(IPC.financePayments, filters)
  },
  tickets: {
    text: (folio) => invoke(IPC.ticketsText, folio),
    print: (folio) => invoke(IPC.ticketsPrint, folio),
    png: (folio) => invoke(IPC.ticketsPng, folio)
  },
  whatsapp: {
    open: (folio, template, ticketPath) => invoke(IPC.whatsappOpen, folio, template, ticketPath)
  },
  files: {
    open: (path) => invoke(IPC.filesOpen, path),
    showInFolder: (path) => invoke(IPC.filesShowInFolder, path)
  },
  clipboard: {
    copyText: (text) => invoke(IPC.clipboardText, text),
    copyImage: (path) => invoke(IPC.clipboardImage, path)
  },
  android: {
    devices: () => invoke(IPC.androidDevices),
    restartServer: () => invoke(IPC.androidRestartServer),
    diagnose: (serial) => invoke(IPC.androidDiagnose, serial),
    capture: (serial) => invoke(IPC.androidCapture, serial),
    recordScreenStart: (serial) => invoke(IPC.androidRecordStart, serial),
    recordScreenStop: (id) => invoke(IPC.androidRecordStop, id),
    reboot: (serial, mode) => invoke(IPC.androidReboot, serial, mode),
    scanApps: (serial) => invoke(IPC.androidScanApps, serial),
    listPackages: (serial, includeSystem) => invoke(IPC.androidListPackages, serial, includeSystem),
    getPackageIcon: (serial, packageName) => invoke(IPC.androidPackageIcon, serial, packageName),
    foregroundApp: (serial) => invoke(IPC.androidForegroundApp, serial),
    appsAction: (input) => invoke(IPC.androidAppsAction, input),
    installApk: (serial, path) => invoke(IPC.androidInstallApk, serial, path),
    chooseApk: () => invoke(IPC.androidChooseApk),
    cleanChrome: (serial) => invoke(IPC.androidCleanChrome, serial),
    openScrcpy: (serial) => invoke(IPC.androidOpenScrcpy, serial),
    stopScrcpy: () => invoke(IPC.androidStopScrcpy),
    batteryInfo: (serial) => invoke(IPC.androidBatteryInfo, serial),
    checkOta: (serial) => invoke(IPC.androidOtaCheck, serial),
    setLanguage: (serial, locale) => invoke(IPC.androidSetLanguage, serial, locale),
    hideDeveloperOptions: (serial) => invoke(IPC.androidHideDeveloperOptions, serial),
    openNetworkSettings: (serial) => invoke(IPC.androidOpenNetworkSettings, serial),
    sendKeyevent: (serial, keycode) => invoke(IPC.androidKeyevent, serial, keycode),
    setOtaEnabled: (serial, enabled) => invoke(IPC.androidOtaToggle, serial, enabled),
    setAnimationScale: (serial, scale) => invoke(IPC.androidAnimationScale, serial, scale),
    factoryReset: (serial, confirmation) => invoke(IPC.androidFactoryReset, serial, confirmation),
    enableWifiAdb: (serial) => invoke(IPC.androidWifiAdbEnable, serial),
    connectWifiAdb: (endpoint) => invoke(IPC.androidWifiAdbConnect, endpoint),
    disconnectWifiAdb: (endpoint) => invoke(IPC.androidWifiAdbDisconnect, endpoint),
    createBackup: (serial) => invoke(IPC.androidBackup, serial),
    extractApk: (serial, packageName) => invoke(IPC.androidExtractApk, serial, packageName),
    exportMigrationBackup: (serial, folder, options) => invoke(IPC.androidMigrationBackup, serial, folder, options),
    pushMigrationBackup: (serial, folder) => invoke(IPC.androidMigrationPush, serial, folder),
    pickFolder: () => invoke(IPC.androidPickFolder),
    dnsProviders: () => invoke(IPC.androidDnsProviders),
    dnsStatus: (serial) => invoke(IPC.androidDnsStatus, serial),
    dnsAnchor: (serial, hostname) => invoke(IPC.androidDnsAnchor, serial, hostname),
    dnsTest: (serial) => invoke(IPC.androidDnsTest, serial),
    dnsAutomatic: (serial) => invoke(IPC.androidDnsAutomatic, serial),
    dnsOff: (serial) => invoke(IPC.androidDnsOff, serial)
  },
  config: {
    get: () => invoke(IPC.configGet),
    update: (input) => invoke(IPC.configUpdate, input),
    chooseLogo: () => invoke(IPC.configChooseLogo),
    chooseLegacyDatabase: () => invoke(IPC.configChooseLegacyDatabase),
    importLegacyDatabase: (path) => invoke(IPC.configImportLegacyDatabase, path)
  },
  printers: {
    status: () => invoke(IPC.printersStatus),
    setDefault: (name) => invoke(IPC.printersSetDefault, name),
    test: () => invoke(IPC.printersTest)
  },
  backup: {
    create: () => invoke(IPC.backupCreate),
    chooseRestore: () => invoke(IPC.backupChooseRestore),
    restore: (path, code) => invoke(IPC.backupRestore, path, code)
  },
  paths: {
    get: () => invoke(IPC.pathsGet),
    open: (path) => invoke(IPC.pathsOpen, path)
  }
}

contextBridge.exposeInMainWorld('api', api)

