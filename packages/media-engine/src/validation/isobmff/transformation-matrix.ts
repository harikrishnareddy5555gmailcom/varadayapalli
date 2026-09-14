/**
 * Universal Media Engine (VME) - ISOBMFF Transformation Matrix Utilities
 * Provides canonical transformation matrix calculation for video track orientation (0°, 90°, 180°, 270°),
 * matrix parsing, and orientation verification complying with ISO/IEC 14496-12 Section 8.4.2.
 */

export class TransformationMatrix {
  /**
   * Derives rotation in degrees (0, 90, 180, 270) from a 9-element 3x3 matrix.
   */
  static deriveRotation(matrix: readonly number[]): number {
    if (!matrix || matrix.length < 9) return 0;

    const a = (matrix[0] ?? 0) / 65536;
    const b = (matrix[1] ?? 0) / 65536;
    const c = (matrix[3] ?? 0) / 65536;
    const d = (matrix[4] ?? 0) / 65536;

    if (Math.round(a) === 0 && Math.round(b) === 1 && Math.round(c) === -1 && Math.round(d) === 0) {
      return 90;
    }
    if (Math.round(a) === -1 && Math.round(b) === 0 && Math.round(c) === 0 && Math.round(d) === -1) {
      return 180;
    }
    if (Math.round(a) === 0 && Math.round(b) === -1 && Math.round(c) === 1 && Math.round(d) === 0) {
      return 270;
    }
    if (Math.round(a) === 1 && Math.round(b) === 0 && Math.round(c) === 0 && Math.round(d) === 1) {
      return 0;
    }

    const rot = Math.round(Math.atan2(b, a) * (180 / Math.PI));
    return ((rot % 360) + 360) % 360;
  }

  /**
   * Generates a canonical 9-element transformation matrix for MP4/QuickTime tkhd atom,
   * including the required translations (tx, ty) to map rotated coordinates into positive screen space.
   *
   * @param rotation - Rotation angle in degrees (0, 90, 180, 270)
   * @param width - Encoded video width (W)
   * @param height - Encoded video height (H)
   */
  static getCanonicalMatrix(rotation: number, width: number, height: number): number[] {
    const normalizedRot = ((Math.round(rotation) % 360) + 360) % 360;
    const W = Math.round(width);
    const H = Math.round(height);

    switch (normalizedRot) {
      case 90:
        // Clockwise 90°: (x, y) -> (-y + H, x)
        // tx = H << 16, ty = 0
        return [
          0,
          0x00010000,
          0,
          -0x00010000,
          0,
          0,
          H * 65536,
          0,
          0x40000000,
        ];

      case 180:
        // 180°: (x, y) -> (-x + W, -y + H)
        // tx = W << 16, ty = H << 16
        return [
          -0x00010000,
          0,
          0,
          0,
          -0x00010000,
          0,
          W * 65536,
          H * 65536,
          0x40000000,
        ];

      case 270:
        // Clockwise 270° (90° CCW): (x, y) -> (y, -x + W)
        // tx = 0, ty = W << 16
        return [
          0,
          -0x00010000,
          0,
          0x00010000,
          0,
          0,
          0,
          W * 65536,
          0x40000000,
        ];

      case 0:
      default:
        // Identity 0°: (x, y) -> (x, y)
        // tx = 0, ty = 0
        return [
          0x00010000,
          0,
          0,
          0,
          0x00010000,
          0,
          0,
          0,
          0x40000000,
        ];
    }
  }

  /**
   * Validates whether a matrix has the canonical rotation and origin translation for a given width and height.
   */
  static isCanonicalMatrix(
    matrix: readonly number[],
    expectedRotation: number,
    width: number,
    height: number,
  ): boolean {
    if (!matrix || matrix.length !== 9) return false;
    const canonical = this.getCanonicalMatrix(expectedRotation, width, height);

    for (let i = 0; i < 9; i++) {
      if (matrix[i] !== canonical[i]) {
        return false;
      }
    }
    return true;
  }
}
