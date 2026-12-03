import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PDFDocument } from 'pdf-lib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function generateCataloguePDF() {
  try {
    const pdfDoc = await PDFDocument.create();
    const catalogDir = path.join(__dirname, '../data_master/Product Catalog Booklet (1)');
    
    // Get all PNG files and sort them numerically
    const files = fs.readdirSync(catalogDir)
      .filter(file => file.endsWith('.png'))
      .sort((a, b) => {
        const numA = parseInt(a.split('.')[0]);
        const numB = parseInt(b.split('.')[0]);
        return numA - numB;
      });

    console.log(`Found ${files.length} catalogue pages...`);

    // Add each image as a page
    for (const file of files) {
      const imagePath = path.join(catalogDir, file);
      const imageBytes = fs.readFileSync(imagePath);
      
      const image = await pdfDoc.embedPng(imageBytes);
      const { width, height } = image.scaleToFit(595, 842); // A4 size
      
      const page = pdfDoc.addPage([595, 842]);
      page.drawImage(image, {
        x: (595 - width) / 2,
        y: (842 - height) / 2,
        width,
        height,
      });
      
      console.log(`Added page: ${file}`);
    }

    // Save PDF
    const outputPath = path.join(__dirname, '../public/data_master/Malwa_Trolley_Catalogue.pdf');
    
    // Create directory if it doesn't exist
    const outputDir = path.dirname(outputPath);
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const pdfBytes = await pdfDoc.save();
    fs.writeFileSync(outputPath, pdfBytes);

    console.log(`✓ PDF generated successfully: ${outputPath}`);
    
  } catch (error) {
    console.error('Error generating PDF:', error);
    process.exit(1);
  }
}

generateCataloguePDF();
