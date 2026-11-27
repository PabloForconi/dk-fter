@echo off
rem Doble clic: instala dependencias la primera vez y abre el juego en el navegador.
cd /d "%~dp0"
if not exist node_modules (
  echo Instalando dependencias, solo la primera vez...
  call npm install
)
call npm run dev
