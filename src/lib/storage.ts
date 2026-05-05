
import { get, set, del, keys } from 'idb-keyval';

/**
 * IndexedDB storage for large files (PDFs)
 */
export const fileStorage = {
  async saveFile(id: string, base64: string): Promise<void> {
    await set(`file_${id}`, base64);
  },

  async getFile(id: string): Promise<string | undefined> {
    return await get(`file_${id}`);
  },

  async deleteFile(id: string): Promise<void> {
    await del(`file_${id}`);
  },
  
  async getAllKeys(): Promise<string[]> {
    const allKeys = await keys();
    return allKeys.filter(k => typeof k === 'string' && k.startsWith('file_')) as string[];
  }
};
