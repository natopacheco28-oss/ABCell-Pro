# Verificación de ABCell Pro V1.1.0

Fecha local: 10 de diciembre de 2026.

## Resultados automatizados

- `npm run typecheck`: Main, preload, shared, renderer, pruebas y E2E sin errores TypeScript.
- `npm run build`: compilación correcta de Main, preload y renderer con electron-vite/Vite.
- `npm test`: **30/30 pruebas unitarias aprobadas** en cuatro archivos.
  - Órdenes, pagos, saldos, liquidación, clientes e inventario.
  - Catálogo, ubicaciones, respaldos, restauración y resets protegidos.
  - Importación de esquema antiguo y WAL sin alterar hashes del origen.
  - Configuración, logos, PBKDF2, licencia/HWID.
  - PNG mayor de 2600 px, CP437, ESC/POS raster, teléfonos y plantillas.
  - Configuración/logos heredados.
  - Parsers ADB, DNS, PNG y guardas de acciones destructivas.
- `npm run test:e2e`: **1/1 flujo E2E aprobado** dentro de Electron con datos temporales.
  - Login real `nato/1208`.
  - Creación de orden y folio.
  - Patrón `1 -> 2 -> 5` y persistencia.
  - Abono y saldo actualizado.
  - Ticket PNG.
  - Alta de producto y ajuste de stock.
  - Respaldo SQLite.
  - Sin errores `pageerror` del renderer.
- `npm run smoke:packaged` sobre `release/win-unpacked/ABCell Pro.exe`: aprobado.
  - Apertura y login.
  - Escritura SQLite en carpeta temporal.
  - Generación PNG con Sharp empaquetado.
  - Respuesta del script de impresoras sin imprimir.

## Portable final

`release/ABCell Pro V1.1.0.exe` se inició como lo haría un usuario. Windows mostró el proceso extraído y una ventana real titulada **ABCell Pro**. La automatización Playwright no es compatible con el lanzador NSIS portable y por eso su intento de conexión agotó el tiempo; el `win-unpacked` sí fue verificado mediante Playwright.

- Tamaño: **131,164,957 bytes**.
- FileVersion/ProductVersion: **1.1.0**.
- SHA-256: `1EF14F19F61B4EAFA716A7F86891D3A5CC8A3262A49F685D1FAED5ED7F92FDA2`.
- Electron: **45.7.0**.
- SQLite: **3.54.1**.
- `npm audit --omit=dev`: **0 vulnerabilidades de producción**.

## Límites que requieren prueba en el taller

No se enviaron trabajos físicos a una impresora, no se desinstalaron/desactivaron apps, no se cambió DNS de un teléfono y no se abrió WhatsApp para enviar mensajes. Las funciones están implementadas, pero drivers, modelos Android y cuentas reales deben validarse manualmente.

## Integridad del original

El proyecto `../ABCell-Pro` permanece en commit `1c4b2434b710f26e78249ae7125226d4bbfb0c68`, sin cambios en `git status`. No se hizo push, no se creó un remoto nuevo y no se modificó `origin`.

## Firma de Windows

El ejecutable no tiene certificado Authenticode. Windows SmartScreen puede mostrar una advertencia de editor desconocido; los metadatos de producto no equivalen a una firma digital.
