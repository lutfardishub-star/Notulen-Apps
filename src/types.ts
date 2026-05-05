
export interface LetterInfo {
  id: string;
  userId: string;
  nomorSurat: string;
  namaInstansi: string;
  perihal: string;
  tanggalSurat: string;
  // AI Enhanced Fields
  extractedDetails?: {
    tanggalRapat?: string;
    waktuRapat?: string;
    lokasiRapat?: string;
    agendaRapat?: string;
    pesertaUndangan?: string[];
  };
  hasFile?: boolean;
  uploadDate: number;
}

export interface MeetingNote {
  id: string;
  userId: string;
  userCode: string;
  letterId: string;
  content: string;
  notulis: string;
  createdAt: number;
}

export type View = 'dashboard' | 'letters' | 'notes';
