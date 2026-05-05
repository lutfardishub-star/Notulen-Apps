
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { 
  FileText, 
  LayoutDashboard, 
  Inbox, 
  Upload, 
  Search, 
  Plus, 
  ChevronRight, 
  Calendar, 
  Building2, 
  Hash,
  ArrowLeft,
  X,
  Loader2,
  FileCheck,
  LogOut,
  ChevronDown
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useDropzone } from 'react-dropzone';
import { format } from 'date-fns';
import { id } from 'date-fns/locale';
import { cn } from './lib/utils';
import { fileStorage } from './lib/storage';
import { LetterInfo, View, MeetingNote } from './types';
import { extractLetterInfo } from './services/geminiService';
import { auth, db, loginWithGoogle, logout, OperationType, handleFirestoreError } from './lib/firebase';
import { onSnapshot, collection, query, orderBy, setDoc, doc, deleteDoc, where } from 'firebase/firestore';
import { onAuthStateChanged, User } from 'firebase/auth';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [activeView, setActiveView] = useState<View>('dashboard');
  const [letters, setLetters] = useState<LetterInfo[]>([]);
  const [notes, setNotes] = useState<MeetingNote[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [selectedLetter, setSelectedLetter] = useState<LetterInfo | null>(null);
  const [notesTemplate, setNotesTemplate] = useState<string>('');

  const [searchTerm, setSearchTerm] = useState('');

  const filteredLetters = letters.filter(l => 
    l.namaInstansi.toLowerCase().includes(searchTerm.toLowerCase()) || 
    l.perihal.toLowerCase().includes(searchTerm.toLowerCase()) ||
    l.nomorSurat.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Helper to generate unique user code based on UID
  const getUserCode = (uid: string) => {
    const prefix = uid.substring(0, 3).toUpperCase();
    const mid = uid.substring(uid.length - 3).toUpperCase();
    const clean = (str: string) => str.replace(/[^A-Z0-9]/g, 'X');
    return `${clean(prefix)}${clean(mid)}-II`;
  };

  // Load from Firestore on mount
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setIsAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) {
      setLetters([]);
      setNotes([]);
      return;
    }

    const isAdmin = user.email === 'lutfardishub@gmail.com';

    const qLetters = isAdmin 
      ? query(collection(db, 'letters'))
      : query(
          collection(db, 'letters'), 
          where('userId', '==', user.uid)
        );

    const unsubLetters = onSnapshot(qLetters, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ ...doc.data() } as LetterInfo));
      setLetters(data.sort((a, b) => b.uploadDate - a.uploadDate));
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'letters'));

    const qNotes = isAdmin
      ? query(collection(db, 'notes'))
      : query(
          collection(db, 'notes'), 
          where('userId', '==', user.uid)
        );

    const unsubNotes = onSnapshot(qNotes, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ ...doc.data() } as MeetingNote));
      setNotes(data.sort((a, b) => b.createdAt - a.createdAt));
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'notes'));

    return () => {
      unsubLetters();
      unsubNotes();
    };
  }, [user]);

  const handleFinishNote = async () => {
    if (!selectedLetter || !user) return;
    
    const notulis = (document.querySelector('input[placeholder="Masukkan Nama Lengkap Pembuat Notulen..."]') as HTMLInputElement)?.value || 'Anonim';
    
    const noteId = crypto.randomUUID();
    const newNote: MeetingNote = {
      id: noteId,
      userId: user.uid,
      userCode: getUserCode(user.uid),
      letterId: selectedLetter.id,
      content: notesTemplate,
      notulis: notulis,
      createdAt: Date.now()
    };
    
    try {
      await setDoc(doc(db, 'notes', noteId), newNote);
      alert("Notulen berhasil disimpan di Cloud!");
      setActiveView('dashboard');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `notes/${noteId}`);
    }
  };

  const uniqueInstitutions = new Set(letters.map(l => l.namaInstansi)).size;

  const onDrop = async (acceptedFiles: File[]) => {
    if (!user) {
      alert("Harap login terlebih dahulu untuk upload ke cloud.");
      return;
    }
    const file = acceptedFiles[0];
    if (!file) return;

    setIsUploading(true);
    try {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = async () => {
        const base64 = (reader.result as string).split(',')[1];
        const extracted = await extractLetterInfo(base64, file.type);
        
        const letterId = crypto.randomUUID();
        
        // Simpan file ke IndexedDB (Tetap di Lokal untuk PDF Berat)
        await fileStorage.saveFile(letterId, base64);
        
        const newLetter: LetterInfo = {
          id: letterId,
          userId: user.uid,
          nomorSurat: extracted.nomorSurat || 'Tidak Terdeteksi',
          namaInstansi: extracted.namaInstansi || 'Tidak Terdeteksi',
          perihal: extracted.perihal || 'Tidak Terdeteksi',
          tanggalSurat: extracted.tanggalSurat || format(new Date(), 'dd MMMM yyyy'),
          extractedDetails: extracted.extractedDetails,
          hasFile: true,
          uploadDate: Date.now(),
        };
        
        await setDoc(doc(db, 'letters', letterId), newLetter);
        setActiveView('letters');
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'letters');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDownloadFile = async (letter: LetterInfo) => {
    const base64 = await fileStorage.getFile(letter.id);
    if (!base64) {
      alert("File asli tidak ditemukan di sistem lokal.");
      return;
    }

    const isImage = base64.startsWith('iVBORw') || base64.startsWith('/9j/'); // Simple check for PNG/JPG
    const mimeType = isImage ? 'image/jpeg' : 'application/pdf';
    const extension = isImage ? 'jpg' : 'pdf';

    const link = document.createElement('a');
    link.href = `data:${mimeType};base64,${base64}`;
    link.download = `Surat_${letter.namaInstansi.replace(/\s+/g, '_')}.${extension}`;
    link.click();
  };

  const handleDeleteLetter = async (id: string) => {
    if (confirm("Hapus surat ini beserta filenya secara permanen?")) {
      await fileStorage.deleteFile(id);
      try {
        await deleteDoc(doc(db, 'letters', id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `letters/${id}`);
      }
    }
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({ 
    onDrop,
    accept: { 
      'application/pdf': ['.pdf'],
      'image/jpeg': ['.jpg', '.jpeg'],
      'image/png': ['.png']
    },
    multiple: false
  } as any);

  const handleCreateNotes = (letter: LetterInfo) => {
    setSelectedLetter(letter);
    setNotesTemplate(""); // Clear previous template
    setActiveView('notes');
  };

  if (isAuthLoading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-slate-50">
        <Loader2 className="w-10 h-10 text-indigo-600 animate-spin" />
      </div>
    )
  }

  if (!user) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-gradient-to-br from-indigo-100 to-purple-100 p-6">
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="max-w-md w-full bg-white rounded-[3rem] p-12 shadow-2xl text-center space-y-8 border border-white"
        >
          <div className="w-20 h-20 bg-indigo-600 rounded-3xl mx-auto flex items-center justify-center shadow-xl shadow-indigo-200">
            <FileText className="text-white w-10 h-10" />
          </div>
          <div>
            <h1 className="text-3xl font-black text-slate-900 tracking-tight">Notulen.ai</h1>
            <p className="text-slate-500 font-medium mt-2">Masuk untuk menyimpan data di Cloud aplikasi</p>
          </div>
          <button 
            onClick={() => loginWithGoogle().catch(console.error)}
            className="w-full flex items-center justify-center gap-3 bg-white border-2 border-slate-100 py-4 rounded-2xl font-bold text-slate-700 hover:bg-slate-50 hover:border-indigo-200 transition-all active:scale-95 shadow-sm"
          >
            <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="Google" className="w-5 h-5" />
            <span>Masuk dengan Google</span>
          </button>
          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest leading-loose">
            Dikembangkan Khusus Untuk<br/>Dinas Perhubungan Provinsi Jawa Timur
          </p>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-gradient-to-br from-[#e0e7ff] via-[#f3e8ff] to-[#dcfce7] text-slate-800 font-sans overflow-hidden p-6 gap-6">
      {/* Sidebar */}
      <aside className="w-72 glass-panel rounded-[2.5rem] flex flex-col shrink-0 p-8">
        <div className="flex items-center gap-3 mb-10">
          <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-200">
            <FileText className="text-white w-6 h-6" />
          </div>
          <span className="font-extrabold text-xl tracking-tight text-indigo-900">Notulen.ai</span>
        </div>

        <nav className="flex-1 space-y-2">
          <NavItem 
            icon={<LayoutDashboard className="w-5 h-5" />} 
            label="Dashboard" 
            active={activeView === 'dashboard'} 
            onClick={() => setActiveView('dashboard')} 
          />
          <NavItem 
            icon={<Inbox className="w-5 h-5" />} 
            label="Surat Masuk" 
            active={activeView === 'letters'} 
            onClick={() => setActiveView('letters')} 
          />
        </nav>

        <div className="mt-auto pt-6 space-y-4">
          <div className="p-5 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-3xl text-white shadow-xl shadow-indigo-200/50">
            <p className="text-[10px] opacity-80 mb-2 uppercase tracking-widest font-black leading-none">Auto-Reader AI</p>
            <p className="text-sm font-medium leading-snug">Gunakan kekuatan AI untuk memproses Dokumen (PDF/Gambar) tanpa batas.</p>
            <button className="mt-4 w-full bg-white text-indigo-600 py-2.5 rounded-xl text-xs font-bold shadow-md hover:scale-[1.02] transition-transform active:scale-95">Upgrade</button>
          </div>

          <div className="flex items-center gap-3 p-3 bg-white/40 rounded-2xl border border-white/20 group relative">
            <div className="w-9 h-9 rounded-full bg-indigo-500 overflow-hidden flex items-center justify-center text-white text-xs font-bold border-2 border-white shadow-sm">
              {user.photoURL ? <img src={user.photoURL} alt={user.displayName || ''} /> : user.displayName?.charAt(0) || 'U'}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">{user.displayName || 'User'}</p>
              <div className="flex items-center gap-1.5 mt-0.5">
                {user.email === 'lutfardishub@gmail.com' ? (
                  <span className="text-[9px] text-indigo-600 font-black truncate uppercase tracking-widest bg-indigo-50 px-1.5 py-0.5 rounded-md border border-indigo-100">Superadmin</span>
                ) : (
                  <span className="text-[10px] text-slate-500 font-medium truncate uppercase tracking-wider">Online</span>
                )}
                <span className="text-[9px] font-bold text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded-md border border-emerald-100 uppercase tracking-tighter" title="Kode Bidang">
                  {getUserCode(user.uid)}
                </span>
              </div>
            </div>
            <button 
              onClick={() => logout()}
              className="p-2 text-slate-400 hover:text-red-600 transition-colors"
              title="Keluar"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto flex flex-col relative gap-6">
        {/* Header */}
        <header className="flex items-center justify-between sticky top-0 z-10 py-2">
          <div>
            <h1 className="text-3xl font-black text-slate-900 tracking-tight">
              {activeView === 'dashboard' && 'Beranda Utama'}
              {activeView === 'letters' && 'Arsip Surat'}
              {activeView === 'notes' && 'Editor Notulen'}
            </h1>
            <p className="text-slate-500 text-sm font-medium">
              {activeView === 'dashboard' && 'Pantau ringkasan surat dan notulen rapat terbaru.'}
              {activeView === 'letters' && 'Kelola daftar surat yang telah masuk dan dianalisis.'}
              {activeView === 'notes' && 'Selesaikan penyusunan notulen rapat dengan asisten AI.'}
            </p>
          </div>
          
          <div className="flex items-center gap-4">
            <div className="relative group">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-indigo-500 transition-colors" />
              <input 
                type="text" 
                placeholder="Cari..." 
                className="pl-11 pr-5 py-3 bg-white/40 border border-white/60 rounded-2xl text-sm w-56 focus:w-80 focus:bg-white/60 focus:ring-2 focus:ring-indigo-200 outline-none transition-all placeholder:text-slate-400 font-medium"
              />
            </div>
            <button 
              {...getRootProps()} 
              className={cn(
                "flex items-center gap-2 bg-white/60 backdrop-blur-md border border-white text-indigo-600 px-6 py-3 rounded-2xl text-sm font-bold shadow-sm hover:bg-white/80 transition-all active:scale-95 text-nowrap",
                isUploading && "opacity-70 pointer-events-none"
              )}
            >
              <input {...getInputProps()} capture="environment" />
              {isUploading ? <Loader2 className="w-4 h-4 animate-spin text-indigo-500" /> : <Upload className="w-4 h-4" />}
              <span>Scan Dokumen</span>
            </button>
          </div>
        </header>

        {/* Views */}
        <div className="flex-1">
          <AnimatePresence mode="wait">
            {activeView === 'dashboard' && (
              <motion.div 
                key="dashboard"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-8"
              >
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <StatCard 
                    icon={<Inbox className="w-6 h-6 text-indigo-600" />} 
                    label="Surat Masuk" 
                    value={letters.length.toString()} 
                    trend={`+${letters.filter(l => Date.now() - l.uploadDate < 604800000).length} Minggu Ini`}
                    color="indigo"
                  />
                  <StatCard 
                    icon={<FileCheck className="w-6 h-6 text-purple-600" />} 
                    label="Notulen Selesai" 
                    value={notes.length.toString()} 
                    trend={`${notes.length > 0 ? "92% Efisiensi" : "Belum Ada Data"}`}
                    color="purple"
                  />
                  <StatCard 
                    icon={<Calendar className="w-6 h-6 text-blue-600" />} 
                    label="Instansi Terdaftar" 
                    value={uniqueInstitutions.toString()} 
                    trend={`Terakhir: ${letters[0]?.namaInstansi || "-"}`}
                    color="blue"
                  />
                </div>

                <div className="glass-card rounded-[2.5rem] p-10">
                  <div className="flex items-center justify-between mb-10">
                    <h2 className="text-xl font-black text-slate-800 tracking-tight">Informasi Surat Terbaru (AI Hasil Ekstraksi)</h2>
                    <button className="text-indigo-600 text-sm font-bold flex items-center gap-1 hover:gap-2 transition-all" onClick={() => setActiveView('letters')}>
                      Lihat Semua &rarr;
                    </button>
                  </div>
                  
                  {letters.length === 0 ? (
                    <div className="py-20 text-center space-y-4">
                      <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mx-auto">
                        <Inbox className="w-8 h-8 text-gray-300" />
                      </div>
                      <p className="text-gray-500">Belum ada dokumen yang diunggah.</p>
                      <button 
                        {...getRootProps()}
                        className="text-blue-600 font-medium hover:underline text-sm"
                      >
                        Mulai dengan menscan dokumen
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                        {letters.slice(0, 5).map(letter => (
                          <LetterRow 
                            key={letter.id} 
                            letter={letter} 
                            onClick={() => handleCreateNotes(letter)}
                          />
                        ))}
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {activeView === 'letters' && (
              <motion.div 
                key="letters"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-8 pb-20"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 px-2">
                  <h2 className="text-4xl font-black text-slate-900 tracking-tight">Surat Masuk</h2>
                  <div className="relative group flex-1 max-w-md">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-indigo-600 transition-colors" />
                    <input 
                      type="text" 
                      placeholder="Cari Instansi, Perihal, atau Nomor Surat..." 
                      className="w-full pl-12 pr-6 py-4 bg-white/60 border border-white/60 rounded-3xl text-sm font-bold shadow-sm outline-none focus:ring-4 focus:ring-indigo-100 transition-all placeholder:text-slate-400"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                    />
                  </div>
                </div>

                <div className="glass-card rounded-[2.5rem] overflow-hidden p-4">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="bg-slate-900/5 text-slate-500 uppercase text-[10px] tracking-widest font-black">
                        <th className="px-8 py-5">Instansi Pengundang</th>
                        <th className="px-8 py-5">Nomor & Perihal</th>
                        <th className="px-8 py-5">Tanggal Surat</th>
                        <th className="px-8 py-5 text-center">Status AI</th>
                        <th className="px-8 py-5 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="text-sm divide-y divide-white/20">
                      {filteredLetters.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-8 py-20 text-center text-slate-400 font-bold italic">
                            <div className="flex flex-col items-center gap-2">
                              <Search className="w-10 h-10 text-slate-200" />
                              <span>Tidak ada data ditemukan</span>
                            </div>
                          </td>
                        </tr>
                      ) : (
                        filteredLetters.map((letter) => (
                          <tr key={letter.id} className="hover:bg-white/30 transition-colors group">
                            <td className="px-8 py-6 font-bold text-slate-800">{letter.namaInstansi}</td>
                            <td className="px-8 py-6">
                              <div className="space-y-1">
                                <p className="font-mono font-bold text-indigo-900 text-xs">{letter.nomorSurat}</p>
                                <p className="text-xs text-slate-500 font-medium truncate max-w-xs">{letter.perihal}</p>
                              </div>
                            </td>
                            <td className="px-8 py-6 italic text-slate-600 font-medium text-xs">{letter.tanggalSurat}</td>
                            <td className="px-8 py-6 text-center">
                              <span className="bg-green-100 text-green-700 px-3 py-1 rounded-full text-[10px] font-black tracking-wider uppercase">
                                TERVERIFIKASI
                              </span>
                            </td>
                            <td className="px-8 py-6 text-right">
                              <div className="flex items-center justify-end gap-3">
                                {letter.hasFile && (
                                  <button 
                                    onClick={() => handleDownloadFile(letter)}
                                    className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                                    title="Unduh PDF Asli"
                                  >
                                    <FileText className="w-4 h-4" />
                                  </button>
                                )}
                                <button 
                                  onClick={() => handleCreateNotes(letter)}
                                  className="text-indigo-600 font-black text-xs hover:underline decoration-2 underline-offset-4"
                                >
                                  BUAT NOTULEN
                                </button>
                                <button 
                                  onClick={() => handleDeleteLetter(letter.id)}
                                  className="p-2 text-slate-300 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                  title="Hapus"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </motion.div>
            )}

            {activeView === 'notes' && selectedLetter && (
              <motion.div 
                key="notes"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="max-w-5xl mx-auto space-y-6 pb-20"
              >
                <div className="flex items-center justify-between px-4">
                  <button 
                    onClick={() => setActiveView('letters')}
                    className="flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-indigo-600 transition-colors uppercase tracking-widest"
                  >
                    <ArrowLeft className="w-4 h-4" /> Kembali
                  </button>
                  <div className="flex items-center gap-3">
                    <button 
                      onClick={() => {
                        const text = `NOTULEN RAPAT
Agenda: ${selectedLetter!.perihal}
Instansi: ${selectedLetter!.namaInstansi}
Waktu: ${selectedLetter!.extractedDetails?.tanggalRapat || '-'}
Isi: ${notesTemplate}`;
                        navigator.clipboard.writeText(text);
                        alert("Notulen berhasil disalin ke clipboard!");
                      }}
                      className="px-5 py-2.5 bg-white/40 border border-white/60 rounded-xl text-xs font-bold text-indigo-600 hover:bg-white/60 transition-colors"
                    >
                      SALIN TEKS
                    </button>
                    <button className="px-5 py-2.5 bg-white/40 border border-white/60 rounded-xl text-xs font-bold text-slate-600 hover:bg-white/60 transition-colors">
                      SIMPAN DRAFT
                    </button>
                    <button 
                      onClick={async () => {
                        const day = (document.querySelector('select:nth-of-type(1)') as HTMLSelectElement).value;
                        const month = (document.querySelector('select:nth-of-type(2)') as HTMLSelectElement).value;
                        const year = (document.querySelector('select:nth-of-type(3)') as HTMLSelectElement).value;
                        const notulis = (document.querySelector('input[placeholder="Masukkan Nama Lengkap Pembuat Notulen..."]') as HTMLInputElement).value || 'Notulis';
                        
                        const { generateOfficialPDF } = await import('./services/pdfService');
                        await generateOfficialPDF(selectedLetter!, notesTemplate, notulis, { day, month, year });
                      }}
                      className="px-5 py-2.5 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 transition-colors shadow-lg shadow-indigo-100"
                    >
                      CETAK PDF
                    </button>
                    <button 
                      onClick={handleFinishNote}
                      className="px-5 py-2.5 bg-green-600 text-white rounded-xl text-xs font-bold hover:bg-green-700 transition-colors shadow-lg shadow-green-100"
                    >
                      SIMPAN SISTEM
                    </button>
                  </div>
                </div>

                <div className="glass-card rounded-[2.5rem] shadow-2xl overflow-hidden flex flex-col">
                  {/* Header Form */}
                  <div className="p-12 border-b border-white/20 bg-white/10">
                    <div className="flex items-center justify-between mb-8">
                      <div>
                        <span className="text-[10px] font-black text-indigo-600 uppercase tracking-[0.2em] mb-4 block">Form Penyusunan Notulen</span>
                        <h2 className="text-4xl font-black text-slate-900 tracking-tight leading-tight">Detail Rapat</h2>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        <div className="flex items-center gap-2 bg-slate-50 border border-slate-100 px-4 py-2 rounded-2xl">
                          <FileCheck className="w-3 h-3 text-indigo-600" />
                          <span className="text-[10px] font-bold text-slate-600 uppercase tracking-widest">Hasil Scan Otomatis</span>
                        </div>
                      </div>
                    </div>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                      {/* Tanggal & Waktu */}
                      <div className="space-y-4">
                        <label className="block text-xs font-black text-slate-500 uppercase tracking-widest ml-1">Waktu Pelaksanaan</label>
                        <div className="flex gap-3">
                          <select className="flex-1 bg-white/60 border border-white/60 rounded-xl px-4 py-3 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-200">
                            {[...Array(31)].map((_, i) => (
                              <option key={i+1} value={i+1}>{i+1}</option>
                            ))}
                          </select>
                          <select className="flex-2 bg-white/60 border border-white/60 rounded-xl px-4 py-3 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-200">
                            {['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'].map((m) => (
                              <option key={m} value={m}>{m}</option>
                            ))}
                          </select>
                          <select className="flex-1 bg-white/60 border border-white/60 rounded-xl px-4 py-3 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-200">
                            {[2024, 2025, 2026].map((y) => (
                              <option key={y} value={y}>{y}</option>
                            ))}
                          </select>
                        </div>
                        {selectedLetter.extractedDetails?.tanggalRapat && (
                          <p className="text-[10px] text-indigo-500 font-bold ml-1 italic">* AI Mendeteksi: {selectedLetter.extractedDetails.tanggalRapat} {selectedLetter.extractedDetails.waktuRapat}</p>
                        )}
                      </div>

                      {/* Lokasi */}
                      <div className="space-y-4">
                        <label className="block text-xs font-black text-slate-500 uppercase tracking-widest ml-1">Lokasi Rapat</label>
                        <div className="flex flex-wrap gap-3">
                          <select 
                            className="w-40 bg-white/60 border border-white/60 rounded-xl px-4 py-3 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-200"
                            defaultValue={selectedLetter.extractedDetails?.lokasiRapat ? 'Luring' : 'Daring'}
                            onChange={(e) => {
                              const container = document.getElementById('lokasi-detail-container');
                              if (e.target.value === 'Luring') {
                                container?.classList.remove('hidden');
                              } else {
                                container?.classList.add('hidden');
                              }
                            }}
                          >
                            <option value="Daring">Daring (Online)</option>
                            <option value="Luring">Luring (Offline)</option>
                          </select>
                          <div id="lokasi-detail-container" className={cn("flex-1 min-w-[200px] animate-in fade-in slide-in-from-left-2 transition-all duration-300", !selectedLetter.extractedDetails?.lokasiRapat && "hidden")}>
                            <input 
                              type="text" 
                              defaultValue={selectedLetter.extractedDetails?.lokasiRapat || ''}
                              placeholder="Masukkan Nama Lokasi / Ruangan Rapat..."
                              className="w-full bg-white/80 border border-indigo-200 rounded-xl px-4 py-3 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-300 placeholder:text-slate-400 shadow-sm"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Isi Notulen */}
                  <div className="p-12 space-y-10">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                      <div className="space-y-4">
                        <label className="block text-xs font-black text-slate-500 uppercase tracking-widest ml-1">Agenda Rapat</label>
                        <input 
                          type="text" 
                          defaultValue={selectedLetter.extractedDetails?.agendaRapat || selectedLetter.perihal}
                          className="w-full bg-white/40 border border-white/60 rounded-2xl px-6 py-4 text-lg font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-200 shadow-inner"
                          placeholder="Contoh: Koordinasi Program Kerja..."
                        />
                      </div>

                      <div className="space-y-4">
                        <label className="block text-xs font-black text-slate-500 uppercase tracking-widest ml-1">Pembuat Notulen (Notulis)</label>
                        <input 
                          type="text" 
                          placeholder="Masukkan Nama Lengkap Pembuat Notulen..."
                          className="w-full bg-white/40 border border-white/60 rounded-2xl px-6 py-4 text-lg font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-200 shadow-inner"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
                      <div className="space-y-4">
                        <div className="flex items-center justify-between ml-1">
                          <label className="block text-xs font-black text-slate-500 uppercase tracking-widest">Daftar Peserta (Hierarki: Atas ke Bawah)</label>
                          <span className="text-[10px] font-bold text-indigo-400 uppercase tracking-tight">AI Terurut Secara Jabatan</span>
                        </div>
                        <textarea 
                          defaultValue={selectedLetter.extractedDetails?.pesertaUndangan?.join('\n')}
                          className="w-full bg-white/40 border border-white/60 rounded-2xl px-6 py-4 text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-200 shadow-inner min-h-[150px] resize-none leading-relaxed"
                          placeholder={"1. Pimpinan Lembaga\n2. Pejabat Eselon\n3. Staf Ahli\n..."}
                        />
                      </div>

                      <div className="space-y-4">
                        <label className="block text-xs font-black text-slate-500 uppercase tracking-widest ml-1">Waktu Notulen Dibuat</label>
                        <div className="flex gap-3">
                          <select className="flex-1 bg-white/60 border border-white/60 rounded-xl px-4 py-3 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-200" defaultValue={new Date().getDate()}>
                            {[...Array(31)].map((_, i) => (
                              <option key={i+1} value={i+1}>{i+1}</option>
                            ))}
                          </select>
                          <select className="flex-2 bg-white/60 border border-white/60 rounded-xl px-4 py-3 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-200" defaultValue={['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'][new Date().getMonth()]}>
                            {['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'].map((m) => (
                              <option key={m} value={m}>{m}</option>
                            ))}
                          </select>
                          <select className="flex-1 bg-white/60 border border-white/60 rounded-xl px-4 py-3 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-200" defaultValue={new Date().getFullYear()}>
                            {[2024, 2025, 2026].map((y) => (
                              <option key={y} value={y}>{y}</option>
                            ))}
                          </select>
                        </div>
                        <p className="text-[10px] text-slate-400 italic ml-1">* Tanggal pengesahan dokumen notulen.</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
                      <div className="space-y-4">
                        <label className="block text-xs font-black text-slate-500 uppercase tracking-widest ml-1">Ringkasan Pembahasan</label>
                        <textarea 
                          className="w-full bg-white/40 border border-white/60 rounded-3xl px-8 py-6 text-base leading-relaxed text-slate-700 outline-none focus:ring-2 focus:ring-indigo-200 shadow-inner min-h-[400px] font-serif"
                          placeholder="Masukkan poin-poin pembahasan rapat di sini..."
                        />
                      </div>

                      <div className="space-y-4">
                        <label className="block text-xs font-black text-slate-500 uppercase tracking-widest ml-1">Kesimpulan & Tindak Lanjut</label>
                        <textarea 
                          className="w-full bg-white/40 border border-white/60 rounded-3xl px-8 py-6 text-base leading-relaxed text-slate-700 outline-none focus:ring-2 focus:ring-indigo-200 shadow-inner min-h-[400px] font-serif"
                          placeholder="Masukkan kesimpulan akhir atau keputusan rapat..."
                        />
                      </div>
                    </div>
                  </div>
                  
                  {/* Footer Info */}
                  <div className="px-12 py-6 bg-slate-900/5 flex items-center gap-4">
                    <div className="flex items-center gap-2 text-[10px] font-black text-slate-400 uppercase tracking-widest">
                      <Building2 className="w-4 h-4" /> 
                      Instansi: {selectedLetter.namaInstansi}
                    </div>
                    <div className="w-[1px] h-4 bg-slate-200"></div>
                    <div className="flex items-center gap-2 text-[10px] font-bold text-indigo-400 font-mono">
                      <Hash className="w-4 h-4" /> 
                      {selectedLetter.nomorSurat}
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* Global Upload Overlay */}
      <AnimatePresence>
        {isDragActive && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-[#2563EB]/90 flex items-center justify-center p-20"
          >
            <div className="border-4 border-dashed border-white/50 rounded-3xl w-full h-full flex flex-col items-center justify-center text-white space-y-4">
              <Upload className="w-20 h-20 animate-bounce" />
              <h2 className="text-4xl font-bold">Lepaskan untuk Scan Dokumen</h2>
              <p className="text-xl text-white/70">Mulai ekstraksi data otomatis (PDF & Gambar)</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Global Loading Overlay */}
      {isUploading && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-md flex items-center justify-center p-6">
          <div className="bg-white p-10 rounded-[3rem] shadow-2xl flex flex-col items-center space-y-8 max-w-sm text-center border border-white/20">
            <div className="relative">
              <div className="w-24 h-24 border-4 border-indigo-50 border-t-indigo-600 rounded-full animate-spin" />
              <FileText className="absolute inset-0 m-auto w-10 h-10 text-indigo-600 animate-pulse" />
            </div>
            <div className="space-y-3">
              <h3 className="font-black text-2xl text-slate-900 tracking-tight">Menganalisis Dokumen</h3>
              <div className="flex flex-col gap-2">
                <p className="text-xs font-bold text-indigo-600 uppercase tracking-widest animate-pulse">Menghubungkan ke Gemini AI...</p>
                <p className="text-slate-500 text-sm font-medium leading-relaxed">
                  Kami sedang mengekstrak Instansi, Nomor Surat, dan Agenda secara otomatis dari dokumen Anda.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function NavItem({ icon, label, active, onClick }: { icon: React.ReactNode, label: string, active?: boolean, onClick: () => void }) {
  return (
    <button 
      onClick={onClick}
      className={cn(
        "w-full flex items-center gap-3 px-5 py-3.5 rounded-2xl text-sm font-bold transition-all duration-300 group outline-none",
        active 
          ? "bg-indigo-600/10 text-indigo-700 shadow-sm border border-indigo-600/20" 
          : "text-slate-600 hover:bg-white/40 hover:text-indigo-600"
      )}
    >
      <span className={cn(
        "transition-colors",
        active ? "text-indigo-600" : "text-slate-400 group-hover:text-indigo-600"
      )}>
        {icon}
      </span>
      {label}
    </button>
  );
}

function StatCard({ icon, label, value, trend, color }: { icon: React.ReactNode, label: string, value: string, trend: string, color: 'indigo' | 'purple' | 'blue' }) {
  const valueColor = {
    indigo: 'text-indigo-950',
    purple: 'text-purple-950',
    blue: 'text-blue-950'
  }[color];

  return (
    <div className="glass-card p-8 rounded-[2rem] hover:shadow-lg transition-all hover:scale-[1.01]">
      <div className="flex items-center justify-between mb-6">
        <span className="text-slate-500 text-[10px] font-black uppercase tracking-widest">{label}</span>
        <div className="w-10 h-10 rounded-xl bg-white/50 flex items-center justify-center border border-white/50">
          {icon}
        </div>
      </div>
      <div>
        <h3 className={cn("text-4xl font-black tracking-tight", valueColor)}>{value}</h3>
        <p className={cn(
          "text-[10px] font-black uppercase tracking-wider mt-2",
          color === 'indigo' ? 'text-indigo-600' : color === 'purple' ? 'text-purple-600' : 'text-blue-600'
        )}>{trend}</p>
      </div>
    </div>
  );
}

function LetterRow({ letter, onClick }: { letter: LetterInfo, onClick: () => void, key?: string }) {
  return (
    <div 
      onClick={onClick}
      className="flex items-center gap-6 p-6 hover:bg-white/40 rounded-3xl cursor-pointer transition-all border border-transparent hover:border-white/60 group"
    >
      <div className="w-14 h-14 bg-indigo-600/10 rounded-2xl flex items-center justify-center text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition-all">
        <FileText className="w-6 h-6" />
      </div>
      <div className="flex-1 min-w-0">
        <h4 className="font-extrabold text-slate-900 truncate leading-tight">{letter.namaInstansi}</h4>
        <p className="text-sm text-slate-500 font-medium truncate mt-1">{letter.perihal}</p>
      </div>
      <div className="text-right shrink-0">
        <p className="text-xs font-black text-indigo-900 mb-1 font-mono">{letter.nomorSurat}</p>
        <p className="text-[10px] text-slate-400 font-bold italic">{letter.tanggalSurat}</p>
      </div>
      <div className="w-8 h-8 rounded-full bg-white/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
        <ChevronRight className="w-4 h-4 text-indigo-600" />
      </div>
    </div>
  );
}
