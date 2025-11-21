import express from 'express';
import cors from 'cors';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { exec } from 'child_process';
import { promisify } from 'util';
import { PDFDocument } from 'pdf-lib';

const execAsync = promisify(exec);

// Importación dinámica de pdfjs-dist para evitar problemas de compatibilidad
let pdfjsLib = null;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;

// Configurar CORS
app.use(cors());
app.use(express.json());

// Configurar multer para manejar archivos
const upload = multer({ 
  dest: 'uploads/',
  limits: { fileSize: 50 * 1024 * 1024 } // 50MB máximo
});

// Crear carpeta uploads si no existe
if (!fs.existsSync('uploads')) {
  fs.mkdirSync('uploads', { recursive: true });
}

// Endpoint para desbloquear PDF
app.post('/api/unlock-pdf', upload.single('pdf'), async (req, res) => {
  let filePath = null;
  
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No se proporcionó ningún archivo PDF' });
    }

    const password = req.body.password || '';
    filePath = req.file.path;

    // Leer el archivo PDF
    const pdfBuffer = fs.readFileSync(filePath);
    
    // Validar que el archivo sea un PDF (debe empezar con %PDF)
    const header = pdfBuffer.toString('ascii', 0, 4);
    if (header !== '%PDF') {
      throw new Error('El archivo no es un PDF válido');
    }
    
    // Convertir a Uint8Array para ambas bibliotecas
    let pdfData = new Uint8Array(pdfBuffer);

    try {
      // Cargar pdfjs-dist dinámicamente si no está cargado
      if (!pdfjsLib) {
        pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
      }

      // Primero, validar la contraseña usando pdfjs-dist
      let pdfDoc = null;
      try {
        const loadingTask = pdfjsLib.getDocument({
          data: pdfData,
          password: password || undefined,
        });
        pdfDoc = await loadingTask.promise;
      } catch (pdfjsError) {
        // Si hay error de contraseña, pdfjs-dist lo indicará
        if (pdfjsError.name === 'PasswordException' || pdfjsError.message?.includes('password')) {
          throw new Error('Contraseña incorrecta');
        }
        throw pdfjsError;
      }

      // Si llegamos aquí, la contraseña es correcta (o el PDF no tiene contraseña)
      // Verificamos si el PDF realmente está encriptado
      const isEncrypted = pdfDoc.isEncrypted;
      
      let unlockedPdfPath = filePath;
      
      // Si el PDF está encriptado, usamos qpdf para desencriptarlo primero
      if (isEncrypted && password) {
        try {
          // Crear un archivo temporal para el PDF desencriptado
          const unlockedFilePath = path.join(path.dirname(filePath), `unlocked_${Date.now()}.pdf`);
          
          // Usar qpdf para desencriptar el PDF
          // Usar --password-file o pasar la contraseña de forma segura
          // Escapar la contraseña para evitar problemas con caracteres especiales
          const escapedPassword = password.replace(/"/g, '\\"').replace(/\$/g, '\\$');
          const qpdfCommand = `qpdf --password="${escapedPassword}" --decrypt "${filePath}" "${unlockedFilePath}"`;
          
          try {
            await execAsync(qpdfCommand, {
              maxBuffer: 10 * 1024 * 1024, // 10MB buffer
            });
            
            // Verificar que el archivo desencriptado se creó correctamente
            if (!fs.existsSync(unlockedFilePath)) {
              throw new Error('qpdf no pudo crear el archivo desencriptado');
            }
            
            // Usar el archivo desencriptado
            unlockedPdfPath = unlockedFilePath;
            
            // Leer el PDF desencriptado
            const unlockedBuffer = fs.readFileSync(unlockedPdfPath);
            pdfData = new Uint8Array(unlockedBuffer);
            
            // Limpiar el archivo original (ya no lo necesitamos)
            if (fs.existsSync(filePath)) {
              fs.unlinkSync(filePath);
            }
          } catch (qpdfError) {
            // Si qpdf no está instalado o hay un error
            if (qpdfError.code === 'ENOENT' || qpdfError.message?.includes('qpdf')) {
              throw new Error(
                'qpdf no está instalado. Por favor instálalo:\n' +
                'Windows: Descarga desde https://qpdf.sourceforge.io/ o usa: choco install qpdf\n' +
                'Linux: sudo apt-get install qpdf o sudo yum install qpdf\n' +
                'macOS: brew install qpdf\n\n' +
                'Error: ' + (qpdfError.message || 'qpdf no encontrado')
              );
            }
            
            // Si la contraseña es incorrecta en qpdf
            if (qpdfError.stderr?.includes('password') || qpdfError.stderr?.includes('incorrect')) {
              throw new Error('Contraseña incorrecta');
            }
            
            throw new Error('Error al desencriptar con qpdf: ' + (qpdfError.message || qpdfError.stderr || 'Desconocido'));
          }
        } catch (qpdfProcessError) {
          throw qpdfProcessError;
        }
      }
      
      // Ahora intentamos cargar con pdf-lib (ya desencriptado si era necesario)
      let originalPdf;
      try {
        originalPdf = await PDFDocument.load(pdfData);
      } catch (firstError) {
        // Si falla, intentamos con ignoreEncryption como último recurso
        try {
          originalPdf = await PDFDocument.load(pdfData, {
            ignoreEncryption: true,
          });
        } catch (secondError) {
          throw new Error(
            'No se pudo procesar el PDF después de desencriptarlo. Error: ' + (secondError.message || 'Desconocido')
          );
        }
      }

      // Crear un nuevo PDF sin protección
      const unlockedPdf = await PDFDocument.create();

      // Copiar todas las páginas al nuevo PDF
      const pages = await unlockedPdf.copyPages(originalPdf, originalPdf.getPageIndices());
      pages.forEach((page) => unlockedPdf.addPage(page));

      // Copiar metadatos si es posible
      try {
        const title = originalPdf.getTitle();
        const author = originalPdf.getAuthor();
        const subject = originalPdf.getSubject();
        const creator = originalPdf.getCreator();
        const producer = originalPdf.getProducer();
        
        if (title) unlockedPdf.setTitle(title);
        if (author) unlockedPdf.setAuthor(author);
        if (subject) unlockedPdf.setSubject(subject);
        if (creator) unlockedPdf.setCreator(creator);
        if (producer) unlockedPdf.setProducer(producer);
      } catch (e) {
        // Ignorar errores de metadatos
      }

      // Generar el PDF desbloqueado
      const pdfBytes = await unlockedPdf.save();

      // Limpiar archivos temporales
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
      if (unlockedPdfPath !== filePath && fs.existsSync(unlockedPdfPath)) {
        fs.unlinkSync(unlockedPdfPath);
      }

      // Enviar el PDF como respuesta
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="pdf-desbloqueado.pdf"');
      res.send(Buffer.from(pdfBytes));
    } catch (error) {
      // Limpiar archivos temporales en caso de error
      if (filePath && fs.existsSync(filePath)) {
        try {
          fs.unlinkSync(filePath);
        } catch (e) {
          // Ignorar errores al limpiar
        }
      }
      
      // Limpiar archivo desencriptado si existe
      const unlockedFiles = fs.readdirSync(path.dirname(filePath) || 'uploads').filter(f => f.startsWith('unlocked_'));
      unlockedFiles.forEach(file => {
        try {
          fs.unlinkSync(path.join(path.dirname(filePath) || 'uploads', file));
        } catch (e) {
          // Ignorar errores al limpiar
        }
      });

      if (error.message?.includes('Contraseña incorrecta') || error.message?.includes('password')) {
        return res.status(400).json({ 
          error: 'Contraseña incorrecta',
          details: error.message 
        });
      }

      throw error;
    }
  } catch (error) {
    // Limpiar archivo temporal en caso de error
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    console.error('Error al procesar PDF:', error);
    res.status(500).json({ 
      error: 'Error al procesar el PDF',
      details: error.message 
    });
  }
});

// Endpoint de salud
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Servidor funcionando correctamente' });
});

app.listen(PORT, () => {
  console.log(`Servidor backend corriendo en http://localhost:${PORT}`);
});

