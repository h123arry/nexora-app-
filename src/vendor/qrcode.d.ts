export type QRErrorCorrectionLevel = 'L' | 'M' | 'Q' | 'H';
export type QRMode = 'Numeric' | 'Alphanumeric' | 'Byte' | 'Kanji';
export interface QRCode {
  addData(data: string, mode?: QRMode): void;
  make(): void;
  getModuleCount(): number;
  isDark(row: number, col: number): boolean;
  createDataURL(cellSize?: number, margin?: number): string;
  createSvgTag(options?: { cellSize?: number; margin?: number; scalable?: boolean }): string;
}
declare function qrcode(typeNumber: number, errorCorrectionLevel: QRErrorCorrectionLevel): QRCode;
export default qrcode;
