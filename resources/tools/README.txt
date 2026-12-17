Coloca aqui las herramientas portables para empaquetado (extraResources/tools).

Estructura recomendada:
resources/tools/adb/adb.exe (+ DLLs de platform-tools)
resources/tools/scrcpy/scrcpy.exe (+ scrcpy-server + DLLs)

ABCell Pro usará estas rutas cuando esté empaquetado (app.isPackaged) y hará fallback al PATH.
