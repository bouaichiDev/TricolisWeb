/** Tenues par rôle (couleurs du personnel terrain, du bureau et des clients). */
export type Outfit = 'driver' | 'clerk' | 'shipper' | 'office' | 'civilian'

export const STYLE: Record<Outfit, { shirt: string; vest: string | null; pants: string; cap: string | null; scanner: boolean }> = {
  driver: { shirt: '#1e3a8a', vest: '#f97316', pants: '#1f2937', cap: '#13254d', scanner: true },
  clerk: { shirt: '#334155', vest: '#facc15', pants: '#27313d', cap: '#13254d', scanner: true },
  shipper: { shirt: '#4d7c0f', vest: '#a3e635', pants: '#3f3f46', cap: null, scanner: false },
  office: { shirt: '#7c3aed', vest: null, pants: '#334155', cap: null, scanner: false },
  civilian: { shirt: '#db2777', vest: null, pants: '#1e40af', cap: null, scanner: false },
}

export const OUTFITS: Record<string, Outfit> = {
  'drv-karim': 'driver', 'drv-sophie': 'driver', 'clk-lucas': 'clerk', 'clk-nadia': 'clerk',
  'shp-paul': 'shipper', 'pln-ines': 'office', 'rcp-client': 'civilian',
}
