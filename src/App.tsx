import { useState, useRef } from 'react'
import { PDFDocument } from 'pdf-lib'
import './App.css'

function App() {
  const [selectedFiles, setSelectedFiles] = useState<File[]>([])
  const [password, setPassword] = useState('')
  const [isProcessing, setIsProcessing] = useState(false)
  const mergeInputRef = useRef<HTMLInputElement>(null)
  const unlockInputRef = useRef<HTMLInputElement>(null)

  // Función para mezclar múltiples PDFs
  const handleMergePDFs = async () => {
    if (selectedFiles.length < 2) {
      alert('Por favor selecciona al menos 2 archivos PDF para mezclar')
      return
    }

    setIsProcessing(true)
    try {
      const mergedPdf = await PDFDocument.create()

      // Agregar todas las páginas de cada PDF
      for (const file of selectedFiles) {
        const arrayBuffer = await file.arrayBuffer()
        const pdf = await PDFDocument.load(arrayBuffer)
        const pages = await mergedPdf.copyPages(pdf, pdf.getPageIndices())
        pages.forEach((page) => mergedPdf.addPage(page))
      }

      // Generar el PDF combinado
      const pdfBytes = await mergedPdf.save()

      // Descargar el PDF resultante
      // Convertir a Uint8Array compatible para evitar problemas de tipos
      const uint8Array = new Uint8Array(pdfBytes)
      const blob = new Blob([uint8Array], { type: 'application/pdf' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'pdfs-combinados.pdf'
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)

      alert('PDFs combinados exitosamente!')
      setSelectedFiles([])
      if (mergeInputRef.current) {
        mergeInputRef.current.value = ''
      }
    } catch (error) {
      console.error('Error al mezclar PDFs:', error)
      alert('Error al mezclar los PDFs. Asegúrate de que todos los archivos sean PDFs válidos.')
    } finally {
      setIsProcessing(false)
    }
  }

  // Función para desbloquear PDF con contraseña usando el backend
  const handleUnlockPDF = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    if (!password) {
      alert('Por favor ingresa la contraseña del PDF')
      if (unlockInputRef.current) {
        unlockInputRef.current.value = ''
      }
      return
    }

    setIsProcessing(true)
    try {
      // Crear FormData para enviar el archivo y la contraseña
      const formData = new FormData()
      formData.append('pdf', file)
      formData.append('password', password)

      // Llamar al endpoint del backend
      const response = await fetch('http://localhost:3001/api/unlock-pdf', {
        method: 'POST',
        body: formData,
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Error al procesar el PDF')
      }

      // Obtener el PDF desbloqueado como blob
      const blob = await response.blob()

      // Descargar el PDF desbloqueado
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = file.name.replace('.pdf', '-desbloqueado.pdf')
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)

      alert('PDF desbloqueado exitosamente!')
      setPassword('')
      if (unlockInputRef.current) {
        unlockInputRef.current.value = ''
      }
    } catch (error: any) {
      console.error('Error al desbloquear PDF:', error)
      alert(`Error: ${error.message || 'Error al procesar el PDF. Asegúrate de que el servidor backend esté corriendo.'}`)
    } finally {
      setIsProcessing(false)
    }
  }

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || [])
    const pdfFiles = files.filter(file => file.type === 'application/pdf')
    
    if (pdfFiles.length !== files.length) {
      alert('Algunos archivos no son PDFs y fueron ignorados')
    }

    setSelectedFiles(pdfFiles)
  }

  return (
    <div className="app-container">
      <h1>Herramienta de Manipulación de PDFs</h1>
      
      <div className="card">
        <h2>1. Combinar Múltiples PDFs</h2>
        <p>Selecciona varios archivos PDF para combinarlos en uno solo</p>
        <input
          ref={mergeInputRef}
          type="file"
          accept=".pdf"
          multiple
          onChange={handleFileSelect}
          disabled={isProcessing}
          style={{ marginBottom: '10px' }}
        />
        {selectedFiles.length > 0 && (
          <div style={{ marginBottom: '10px' }}>
            <p><strong>Archivos seleccionados: {selectedFiles.length}</strong></p>
            <ul style={{ textAlign: 'left', display: 'inline-block' }}>
              {selectedFiles.map((file, index) => (
                <li key={index}>{file.name}</li>
              ))}
            </ul>
          </div>
        )}
        <button 
          onClick={handleMergePDFs}
          disabled={isProcessing || selectedFiles.length < 2}
        >
          {isProcessing ? 'Procesando...' : 'Combinar PDFs'}
        </button>
      </div>

      <div className="card">
        <h2>2. Desbloquear PDF con Contraseña</h2>
        <p>Sube un PDF protegido con contraseña para desbloquearlo</p>
        <input
          type="password"
          placeholder="Ingresa la contraseña del PDF"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={isProcessing}
          style={{ 
            marginBottom: '10px', 
            padding: '8px', 
            width: '300px',
            fontSize: '14px'
          }}
        />
        <br />
        <input
          ref={unlockInputRef}
          type="file"
          accept=".pdf"
          onChange={handleUnlockPDF}
          disabled={isProcessing}
          style={{ marginBottom: '10px' }}
        />
        <p style={{ fontSize: '12px', color: '#666', marginTop: '10px' }}>
          Esta funcionalidad utiliza el backend para procesar PDFs encriptados de forma más eficiente.
        </p>
      </div>
    </div>
  )
}

export default App
