# Arquitectura de ABCell Pro Electron

## Separación de procesos

- **Main:** SQLite, configuración, licencia/HWID, archivos, ADB, impresora, PNG y WhatsApp. Ninguna operación privilegiada depende del renderer.
- **Preload:** adaptador mínimo `window.api` basado en `contextBridge` e `ipcRenderer.invoke`. Cada canal es explícito y devuelve una Promise tipada.
- **Renderer:** React y Tailwind. No importa Node, Electron, SQLite ni rutas privilegiadas.
- **Shared:** contratos TypeScript y catálogos compartidos; no contiene efectos laterales.

## Persistencia compatible

Se conservan las tablas `ordenes`, `pagos_orden`, `servicios_catalogo`, `ubicaciones`, `notificaciones_wa` e `inventario`, sus nombres de columnas, folios, textos de fecha locales y datos semilla del sistema anterior. Las escrituras compuestas se agrupan en transacciones para evitar estados parciales. La fuente Python nunca se abre en modo escritura durante la importación.

## Decisiones de seguridad

- El renderer no puede ejecutar comandos ADB arbitrarios.
- Todo dispositivo ADB se selecciona con `-s <serial>`; una mutación sin serial se rechaza.
- Los nombres de paquetes Android se validan y los paquetes críticos se protegen.
- La impresión usa un script PowerShell fijo y P/Invoke del spooler; el renderer no suministra código PowerShell.
- Las rutas de archivos se resuelven en Main y los selectores usan diálogos nativos.
- El resultado de WhatsApp distingue apertura aceptada de envío/entrega, que no pueden conocerse mediante `wa.me`.

## Datos sensibles

La aplicación necesita conservar el PIN/patrón para el servicio técnico. Estos valores permanecen locales, pero SQLite, PNG, respaldos y portapapeles no sustituyen cifrado o control físico. No se envían a ningún servidor de la aplicación.

## Pruebas y límites

Las pruebas automatizadas cubren reglas de negocio, migración sobre copias y transformadores de integraciones. La impresión física, el comportamiento de cada modelo Android, permisos del fabricante, WhatsApp Web/Desktop y drivers requieren una validación manual en el taller. Ningún resultado simulado se presenta como prueba de hardware.
