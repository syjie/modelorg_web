import http from './http'
export interface RegionOption { code: string; name: string; parent: string; level: number }
export const fetchRegions = (): Promise<RegionOption[]> => http.get('/regions')
