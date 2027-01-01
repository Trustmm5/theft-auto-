import RAPIER from '@dimforge/rapier3d-compat';

export interface StaticBoxCollider {
  id: string;
  cx: number;
  cy: number;
  cz: number;
  hx: number;
  hy: number;
  hz: number;
  kind: 'building' | 'wall' | 'ramp' | 'prop' | 'pier';
}

/**
 * Rapier3D physics wrapper with safe initialization and deterministic AABB/ray fallback
 * so collisions, cover, and camera spring-arm pull-in stay rock solid on every browser.
 */
export class PhysicsWorld {
  private world: RAPIER.World | null = null;
  private ready = false;
  public readonly boxes: StaticBoxCollider[] = [];

  async init(): Promise<void> {
    try {
      await RAPIER.init();
      this.world = new RAPIER.World({ x: 0, y: -9.81 * 2.1, z: 0 });
      this.ready = true;
      // Add static ground plane beneath sea floor
      const groundDesc = RAPIER.ColliderDesc.cuboid(500, 1, 500).setTranslation(0, -9, 0);
      this.world.createCollider(groundDesc);
      // Register any boxes already queued before init completed
      for (const b of this.boxes) {
        this.attachRapierBox(b);
      }
    } catch {
      this.ready = false;
    }
  }

  get isReady(): boolean {
    return this.ready;
  }

  addStaticBox(box: StaticBoxCollider): void {
    this.boxes.push(box);
    if (this.ready && this.world) {
      this.attachRapierBox(box);
    }
  }

  private attachRapierBox(box: StaticBoxCollider): void {
    if (!this.world) return;
    const desc = RAPIER.ColliderDesc.cuboid(box.hx, box.hy, box.hz).setTranslation(
      box.cx,
      box.cy,
      box.cz
    );
    this.world.createCollider(desc);
  }

  step(dt: number): void {
    if (this.ready && this.world) {
      this.world.timestep = Math.min(dt, 0.05);
      this.world.step();
    }
  }

  /**
   * Resolves horizontal circle-vs-AABB collision for player, NPCs, or vehicles.
   * Returns adjusted (x, z), whether a wall was hit, and the wall normal for cover snapping.
   */
  resolveHorizontal(
    x: number,
    y: number,
    z: number,
    radius: number,
    height: number
  ): { x: number; z: number; hit: boolean; nx: number; nz: number } {
    let rx = x;
    let rz = z;
    let hit = false;
    let nx = 0;
    let nz = 0;
    const feet = y + 0.15;
    const head = y + height;

    for (let i = 0; i < this.boxes.length; i++) {
      const b = this.boxes[i];
      if (b.kind === 'pier' || b.kind === 'ramp') continue;
      // Vertical overlap check
      if (head <= b.cy - b.hy || feet >= b.cy + b.hy) continue;
      const minX = b.cx - b.hx;
      const maxX = b.cx + b.hx;
      const minZ = b.cz - b.hz;
      const maxZ = b.cz + b.hz;

      const closestX = Math.max(minX, Math.min(rx, maxX));
      const closestZ = Math.max(minZ, Math.min(rz, maxZ));
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        hit = true;
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          const pnx = dx / dist;
          const pnz = dz / dist;
          rx += pnx * push;
          rz += pnz * push;
          nx = pnx;
          nz = pnz;
        } else {
          // Inside box: push out along shallowest axis
          const dl = rx - minX;
          const dr = maxX - rx;
          const dt = rz - minZ;
          const db = maxZ - rz;
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) { rx = minX - radius; nx = -1; nz = 0; }
          else if (m === dr) { rx = maxX + radius; nx = 1; nz = 0; }
          else if (m === dt) { rz = minZ - radius; nx = 0; nz = -1; }
          else { rz = maxZ + radius; nx = 0; nz = 1; }
        }
      }
    }
    return { x: rx, z: rz, hit, nx, nz };
  }

  /** Fast ray-vs-AABB intersection for camera spring-arm collision and bullet/LOS occlusion */
  raycastBoxes(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number
  ): number {
    let best = maxDist;
    const invX = Math.abs(dx) > 1e-6 ? 1 / dx : 1e9;
    const invY = Math.abs(dy) > 1e-6 ? 1 / dy : 1e9;
    const invZ = Math.abs(dz) > 1e-6 ? 1 / dz : 1e9;

    for (let i = 0; i < this.boxes.length; i++) {
      const b = this.boxes[i];
      if (b.kind === 'pier' || b.kind === 'ramp') continue;
      const t1 = (b.cx - b.hx - ox) * invX;
      const t2 = (b.cx + b.hx - ox) * invX;
      const t3 = (b.cy - b.hy - oy) * invY;
      const t4 = (b.cy + b.hy - oy) * invY;
      const t5 = (b.cz - b.hz - oz) * invZ;
      const t6 = (b.cz + b.hz - oz) * invZ;

      const tmin = Math.max(Math.min(t1, t2), Math.min(t3, t4), Math.min(t5, t6));
      const tmax = Math.min(Math.max(t1, t2), Math.max(t3, t4), Math.max(t5, t6));
      if (tmax >= 0 && tmin <= tmax && tmin >= 0 && tmin < best) {
        best = tmin;
      }
    }
    return best;
  }

  hasLineOfSight(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number
  ): boolean {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.05) return true;
    const hit = this.raycastBoxes(ax, ay, az, dx / dist, dy / dist, dz / dist, dist);
    return hit >= dist - 0.5;
  }

  dispose(): void {
    try {
      this.world?.free();
    } catch {
      // ignore
    }
    this.world = null;
    this.ready = false;
  }
}
