import express from 'express';
import cors from 'cors';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PDFDocument } from 'pdf-lib';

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

    // Leer el archivo PDF y convertir a Uint8Array
    const pdfBuffer = fs.readFileSync(filePath);
    const pdfData = new Uint8Array(pdfBuffer);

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
      // Ahora intentamos cargar con pdf-lib usando ignoreEncryption
      let originalPdf;
      try {
        originalPdf = await PDFDocument.load(pdfData, {
          ignoreEncryption: true,
        });
      } catch (pdfLibError) {
        // Si pdf-lib no puede cargar incluso con ignoreEncryption,
        // el PDF podría tener una protección muy fuerte
        throw new Error('No se pudo desbloquear el PDF. El archivo puede tener una protección muy fuerte.');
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

      // Limpiar archivo temporal
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }

      // Enviar el PDF como respuesta
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="pdf-desbloqueado.pdf"');
      res.send(Buffer.from(pdfBytes));
    } catch (error) {
      // Limpiar archivo temporal en caso de error
      if (filePath && fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }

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

