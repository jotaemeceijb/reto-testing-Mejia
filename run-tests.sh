#!/usr/bin/env bash
set -e

echo "Limpiando reportes anteriores..."
rm -rf reportes test-results .tmp || true
mkdir -p reportes screenshots

echo "Ejecutando tests..."
npx playwright test

echo "Abriendo reporte HTML..."
npx playwright show-report reportes
