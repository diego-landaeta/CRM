import client from '@/shared/api/client';

export interface ConexionesDelCampus {
  id: number;
  nombre: string;
  anuncios: Array<{ nombre: string; falla: boolean; ultima: string | null }>;
  instagram: Array<{ nombre: string; encendida: boolean; falla: boolean }>;
  pixel: { id: string; conectado: boolean; encendido: boolean } | null;
}
export interface AvisosDeMeta {
  estado: 'sin_app' | 'sin_poner' | 'otra' | 'incompletos' | 'bien' | 'error';
  direccion: string | null;
  van_a?: string;
  detalle?: string;
}

export const conexionesApi = {
  campus: (ambito: { projectId?: number; issuerId?: number }) => client.get<ConexionesDelCampus[]>('/meta-ads/conexiones', { params: ambito }),
  avisos: () => client.get<AvisosDeMeta>('/instagram/avisos'),
  ponerAvisos: (cambiar: boolean) => client.post<AvisosDeMeta>('/instagram/avisos', { cambiar }),
};
