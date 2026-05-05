
import { GoogleGenAI, Type } from "@google/genai";
import { LetterInfo } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export async function extractLetterInfo(fileBase64: string, mimeType: string): Promise<Partial<LetterInfo>> {
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: [
      {
        parts: [
          {
            text: `TUGAS: Ekstraksi Data Dokumen.
Format Output: JSON Saja.
Fokus: Halaman pertama (Header/Kop Surat).

Field yang wajib diekstrak:
- nomorSurat: Nomor resmi surat.
- namaInstansi: Nama lembaga di kop surat.
- perihal: Inti pesan surat.
- tanggalSurat: Tanggal surat dibuat (biasanya di kanan atas/bawah).
- extractedDetails:
  - tanggalRapat: Tanggal acara jika disebutkan.
  - waktuRapat: Jam acara.
  - lokasiRapat: Tempat/Medium (Daring/Alamat).
  - agendaRapat: Poin utama agenda.
  - pesertaUndangan: Hierarki undangan (paling tinggi ke rendah).

Instruksi tambahan: Jika data tidak ditemukan, isi dengan "Tidak Terdeteksi".`
          },
          {
            inlineData: {
              data: fileBase64,
              mimeType: mimeType
            }
          }
        ]
      }
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          nomorSurat: { type: Type.STRING },
          namaInstansi: { type: Type.STRING },
          perihal: { type: Type.STRING },
          tanggalSurat: { type: Type.STRING },
          extractedDetails: {
            type: Type.OBJECT,
            properties: {
              tanggalRapat: { type: Type.STRING },
              waktuRapat: { type: Type.STRING },
              lokasiRapat: { type: Type.STRING },
              agendaRapat: { type: Type.STRING },
              pesertaUndangan: { 
                type: Type.ARRAY,
                items: { type: Type.STRING }
              }
            }
          }
        },
        required: ["nomorSurat", "namaInstansi", "perihal", "tanggalSurat"]
      }
    }
  });

  try {
    const data = JSON.parse(response.text);
    return data;
  } catch (e) {
    console.error("Failed to parse Gemini response", e);
    return {};
  }
}
