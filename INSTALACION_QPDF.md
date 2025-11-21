# Instalación de qpdf

Para desbloquear PDFs encriptados, necesitas tener `qpdf` instalado en tu sistema.

## Windows

### Opción 1: Usando Chocolatey (recomendado)
```bash
choco install qpdf
```

### Opción 2: Descarga manual
1. Ve a https://qpdf.sourceforge.io/
2. Descarga la versión para Windows
3. Extrae el archivo y agrega la carpeta `bin` al PATH del sistema

### Opción 3: Usando Scoop
```bash
scoop install qpdf
```

## Linux

### Ubuntu/Debian
```bash
sudo apt-get update
sudo apt-get install qpdf
```

### CentOS/RHEL/Fedora
```bash
sudo yum install qpdf
# o para versiones más recientes:
sudo dnf install qpdf
```

## macOS

### Usando Homebrew (recomendado)
```bash
brew install qpdf
```

## Verificar instalación

Después de instalar, verifica que qpdf esté disponible:

```bash
qpdf --version
```

Deberías ver algo como: `qpdf version 10.x.x`

## Notas

- Asegúrate de que `qpdf` esté en tu PATH del sistema
- Si instalas qpdf después de iniciar el servidor, reinícialo para que detecte la instalación
- El servidor mostrará un mensaje claro si qpdf no está instalado cuando intentes desbloquear un PDF

