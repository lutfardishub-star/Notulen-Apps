import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { LetterInfo } from '../types';

export const generateOfficialPDF = async (letter: LetterInfo, content: string, notulis: string, dateInfo: { day: string, month: string, year: string }) => {
  const doc = new jsPDF({
    orientation: 'p',
    unit: 'mm',
    format: 'a4'
  });

  // --- KOP SURAT ---
  // Logo Provinsi Jawa Timur
  try {
    const logoUrl = 'https://upload.wikimedia.org/wikipedia/commons/thumb/d/d7/Coat_of_arms_of_East_Java.svg/300px-Coat_of_arms_of_East_Java.svg.png';
    doc.addImage(logoUrl, 'PNG', 20, 10, 20, 25);
  } catch (e) {
    console.error("Gagal memuat logo Jatim", e);
    // Logo Placeholder as fallback
    doc.setDrawColor(0);
    doc.setLineWidth(0.5);
    doc.circle(28, 22, 12); // Mandala/Logo area
    doc.setFontSize(8);
    doc.text('LOGO', 28, 22, { align: 'center' });
    doc.text('PROV JATIM', 28, 26, { align: 'center' });
  }

  // Header Text
  doc.setFont('times', 'bold');
  doc.setFontSize(14);
  doc.text('PEMERINTAH PROVINSI JAWA TIMUR', 110, 15, { align: 'center' });
  
  doc.setFontSize(18);
  doc.text('DINAS PERHUBUNGAN', 110, 22, { align: 'center' });
  
  doc.setFont('times', 'normal');
  doc.setFontSize(9);
  doc.text('Jl. Ahmad Yani No. 268 Surabaya, Telp. (031) 8292224, 8292440', 110, 27, { align: 'center' });
  doc.text('Fax. (031) 8292223, Website: dishub.jatimprov.go.id', 110, 31, { align: 'center' });
  doc.text('SURABAYA 60235', 110, 35, { align: 'center' });

  // Double Line
  doc.setLineWidth(0.8);
  doc.line(20, 38, 190, 38);
  doc.setLineWidth(0.2);
  doc.line(20, 39, 190, 39);

  // --- JUDUL ---
  doc.setFont('times', 'bold');
  doc.setFontSize(14);
  doc.text('NOTULEN RAPAT', 105, 50, { align: 'center' });
  
  // --- INFORMASI RAPAT ---
  doc.setFontSize(11);
  doc.setFont('times', 'normal');
  
  const leftCol = 25;
  const valCol = 65;
  let currentY = 60;

  const rowHeight = 7;

  doc.text('Hari / Tanggal', leftCol, currentY);
  doc.text(`: ${letter.extractedDetails?.tanggalRapat || '-'}`, valCol, currentY);
  currentY += rowHeight;

  doc.text('Waktu', leftCol, currentY);
  doc.text(`: ${letter.extractedDetails?.waktuRapat || '-'}`, valCol, currentY);
  currentY += rowHeight;

  doc.text('Tempat', leftCol, currentY);
  doc.text(`: ${letter.extractedDetails?.lokasiRapat || '-'}`, valCol, currentY);
  currentY += rowHeight;

  doc.text('Acara / Agenda', leftCol, currentY);
  const agendaLines = doc.splitTextToSize(letter.extractedDetails?.agendaRapat || letter.perihal, 120);
  doc.text(':', valCol, currentY);
  doc.text(agendaLines, valCol + 3, currentY);
  currentY += (agendaLines.length * 5) + 5;

  // --- PESERTA ---
  doc.setFont('times', 'bold');
  doc.text('Peserta Rapat:', leftCol, currentY);
  currentY += 5;

  const participants = letter.extractedDetails?.pesertaUndangan || [];
  if (participants.length > 0) {
    autoTable(doc, {
      startY: currentY,
      head: [['No', 'Nama / Jabatan / Instansi']],
      body: participants.map((p, i) => [i + 1, p]),
      theme: 'grid',
      styles: { font: 'times', fontSize: 10 },
      headStyles: { fillColor: [240, 240, 240], textColor: [0, 0, 0], fontStyle: 'bold' },
      margin: { left: 25, right: 25 }
    });
    currentY = (doc as any).lastAutoTable.finalY + 10;
  } else {
    doc.setFont('times', 'italic');
    doc.text('Tidak ada daftar peserta terlampir.', leftCol + 5, currentY);
    currentY += 10;
  }

  // --- ISI PEMBAHASAN ---
  doc.setFont('times', 'bold');
  doc.text('Hasil Pembahasan / Notulensi:', leftCol, currentY);
  currentY += 7;
  
  doc.setFont('times', 'normal');
  const contentLines = doc.splitTextToSize(content || 'Belum ada isi pembahasan.', 160);
  doc.text(contentLines, leftCol, currentY);
  currentY += (contentLines.length * 5) + 20;

  // --- TANDA TANGAN ---
  const signX = 140;
  doc.text(`Surabaya, ${dateInfo.day} ${dateInfo.month} ${dateInfo.year}`, signX, currentY);
  currentY += 5;
  doc.text('Notulis,', signX, currentY);
  
  currentY += 25;
  doc.setFont('times', 'bold');
  doc.text(notulis, signX, currentY);
  doc.line(signX, currentY + 1, signX + 40, currentY + 1);

  // Download
  doc.save(`Notulen_${letter.namaInstansi.replace(/\s+/g, '_')}_${dateInfo.day}${dateInfo.month}${dateInfo.year}.pdf`);
};
