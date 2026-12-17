# ABCell Pro V1.1.0 — Electron

Aplicación de escritorio local para la gestión de taller, migrada desde Python/PySide6 a Electron, React, TypeScript y Tailwind CSS. El proyecto Python original permanece separado en `../ABCell-Pro` y no es necesario para ejecutar esta aplicación.

## Requisitos de desarrollo

- Windows 10/11.
- Node.js LTS y npm.
- Git.
- Visual Studio Build Tools 2022 con la carga **Desarrollo para el escritorio con C++**, necesaria si no hay un binario precompilado compatible de `better-sqlite3`.
- ADB de Google para las herramientas Android. Puede colocarse en `data/platform-tools`, estar en `PATH` o en el SDK de Android.
- Una impresora ESC/POS compatible para impresión térmica RAW de 58/80 mm.

## Instalación y ejecución

```powershell
npm install
npm run dev
```

`npm install` descarga el binario de Electron e instala las dependencias nativas para su versión. Si se cambia Electron o se actualiza la dependencia SQLite sin usar el proceso anterior:

```powershell
npm run rebuild
```

## Verificación

```powershell
npm run typecheck
npm test
npm run build
npm run test:e2e
```

Las pruebas unitarias se ejecutan con el binario de Electron en modo Node para cargar `better-sqlite3` con el ABI correcto. La prueba E2E abre la aplicación con una carpeta temporal y verifica login, orden, patrón, abono, PNG, inventario y respaldo sin usar datos reales.

Después de `npm run dist`, puede repetirse la prueba de humo del paquete:

```powershell
npm run smoke:packaged
```

Las pruebas de hardware no se simulan: impresora, Android y WhatsApp requieren validación física/manual.

## Empaquetado portable local

```powershell
npm run dist
```

El ejecutable se genera en `release/ABCell Pro V1.1.0.exe`. No instala ni sustituye la versión Python. También puede generarse una carpeta sin empaquetar:

```powershell
npm run dist:dir
```

## Datos y portabilidad

En desarrollo los datos se guardan en `data/` dentro de este proyecto. En el ejecutable portable se guardan junto al `.exe`, en `data/`. Si esa ubicación no permite escritura se usa `%LOCALAPPDATA%\ABCell_Gestion_Taller_Electron`.

Archivos principales:

- `abcell_taller.db`: órdenes, pagos, servicios, ubicaciones, avisos e inventario.
- `config.json`: taller, apariencia, impresión, WhatsApp y código operativo.
- `license.json`: sesión vinculada al HWID.
- `logos/`, `tickets/`, `capturas_adb/` y `respaldos/`: recursos generados.

La importación de una instalación Python se realiza desde Configuración. La aplicación selecciona y valida la fuente, crea una copia propia y nunca migra ni escribe en la base original. Para obtener una copia consistente, cierra antes la aplicación Python. Conserva el original y su carpeta `data/` como respaldo.

## Seguridad

- `contextIsolation: true` y `nodeIntegration: false`.
- API IPC explícita y tipada mediante `contextBridge`; no se expone SQL ni shell arbitrario.
- Navegación del renderer bloqueada y apertura externa limitada a HTTPS.
- Operaciones financieras compuestas en transacciones SQLite.
- Acciones destructivas con confirmación; los borrados masivos generan respaldo previo.
- PIN, patrón e IMEI son datos sensibles: se conserva la compatibilidad del taller y deben protegerse los archivos, tickets y respaldos.

El primer inicio utiliza las credenciales heredadas del sistema original. El usuario maestro puede configurar las credenciales del negocio con **Ctrl+M**. **Ctrl+P** abre las funciones protegidas por el código operativo, que es una credencial distinta.

## Alcance de integraciones

- **Impresión:** envío ESC/POS RAW al spooler de Windows. “Enviado” no certifica que el papel se haya impreso físicamente.
- **PNG:** nota digital local con vista previa y apertura/copia mediante el sistema operativo.
- **WhatsApp:** abre `wa.me` con texto. No envía automáticamente ni confirma entrega; la imagen se pega manualmente.
- **ADB:** diagnóstico y acciones Android asíncronas. El escaneo de aplicaciones es heurístico, no un antivirus. `pm clear` borra todos los datos de la aplicación seleccionada y requiere confirmación.
- **Caja:** reportes calculados con pagos y órdenes reales. No se presentan como cortes de turno ni conciliación bancaria.

## Créditos

powered by Nathanael Pacheco — Contáctanos al 986 110 7921 para desarrollo de sistemas a tu medida.
