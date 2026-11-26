// The live floor: a clay-model org on a studio grid. Rank = terrace height and depth; thin rouge
// lines show who reports to whom. Saffron = a real agent turn running now; jade = delivered.
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Grid, Html, OrbitControls, QuadraticBezierLine, RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { deptHex } from "../lib/dept";
import { useTheme, type Theme } from "../lib/theme";
import { CEO_ID, layout, type FloorNode, type Placed } from "./model";

/** WebGL can't read CSS variables, so the floor carries its own copy of the palette per theme. */
const PALETTES = {
  light: {
    bg: "#f7f3ef", ground: "#f3eee9", gridCell: "#e6ddd5", gridSection: "#d8ccc2",
    clay: "#efe7de", clayDark: "#dccfc3", accent: "#d1185a", live: "#ff9100", done: "#0e9f78",
    hemiSky: "#ffffff", hemiGround: "#ddd0c4", hemi: 1.6, key: 1.7, fill: 0.45, shadow: "#3b2230", shadowOpacity: 0.36,
    desk: "#fbf7f2", laptop: "#cfc6cc", screenOff: "#e6dee2", screenOn: "#ffd9a8", skinMix: "#fbf1ea",
    plate: "rgba(255,253,251,.96)", plateSel: "#fce8f0", bubble: "#fffdfb", text: "#1b1419", muted: "#5b4f58",
    faint: "#716570", liveInk: "#9a4700", doneInk: "#0a6a51", idleDot: "#c4b7ad", plateShadow: "43,22,33",
  },
  dark: {
    bg: "#131015", ground: "#16121a", gridCell: "#241e29", gridSection: "#342c3b",
    clay: "#3a3240", clayDark: "#4a4152", accent: "#ff4f8b", live: "#ffae3d", done: "#2fd3a0",
    hemiSky: "#e9dcef", hemiGround: "#2a2030", hemi: 1.1, key: 1.25, fill: 0.5, shadow: "#000000", shadowOpacity: 0.6,
    desk: "#4a4152", laptop: "#5c5266", screenOff: "#2a2430", screenOn: "#ffcf8a", skinMix: "#f3dccd",
    plate: "rgba(32,27,35,.94)", plateSel: "#3a1526", bubble: "#241e28", text: "#f5eef2", muted: "#bfb4bd",
    faint: "#998e98", liveInk: "#ffc677", doneInk: "#6fe7c1", idleDot: "#554b5c", plateShadow: "0,0,0",
  },
} as const;
type Palette = (typeof PALETTES)[Theme];

interface Props {
  nodes: FloorNode[];
  onSelect?: (id: string) => void;
  selectedId?: string | null;
  /** Landing page: slow sway, no orbit controls. */
  showcase?: boolean;
  /** Show the latest-update bubble for this long after it lands. */
  bubbleMs?: number;
}

export default function Floor3D({ nodes, onSelect, selectedId, showcase, bubbleMs = 18000 }: Props) {
  const { placed, width, depth, maxTop } = useMemo(() => layout(nodes), [nodes]);
  const byId = useMemo(() => new Map(placed.map((p) => [p.id, p])), [placed]);
  const reduced = useReducedMotion();
  const theme = useTheme();
  const pal: Palette = PALETTES[theme];
  const dept = deptHex(theme);
  // drei <Html> labels mounted in the same tick as the canvas get wiped by a root re-mount race,
  // so labels appear one frame after the canvas is ready.
  const [labels, setLabels] = useState(false);
  return (
    <Canvas
      onCreated={() => requestAnimationFrame(() => requestAnimationFrame(() => setLabels(true)))}
      flat
      dpr={[1, 2]}
      camera={{ position: [0, 9, 15], fov: 32, near: 0.5, far: 120 }}
      gl={{ antialias: true, preserveDrawingBuffer: false }}
      style={{ background: pal.bg }}
      aria-label="3D view of the team"
    >
      <color attach="background" args={[pal.bg]} />
      <fog attach="fog" args={[pal.bg, 40, 90]} />
      <hemisphereLight args={[pal.hemiSky, pal.hemiGround, pal.hemi]} />
      <directionalLight position={[6, 14, 9]} intensity={pal.key} />
      <directionalLight position={[-8, 6, -4]} intensity={pal.fill} />

      <Sway enabled={!!showcase && !reduced}>
        <Studio pal={pal} />
        {placed.map((p) => {
          const parent = p.parentId ? byId.get(p.parentId) : undefined;
          return parent ? <Link key={`l-${p.id}`} from={p} to={parent} pulseKey={p.updateId} reduced={reduced} pal={pal} /> : null;
        })}
        {placed.map((p) => (
          <Station key={p.id} p={p} selected={selectedId === p.id} onSelect={onSelect} bubbleMs={bubbleMs} reduced={reduced} labels={labels} pal={pal} color={p.id === CEO_ID ? pal.accent : dept[p.dept as keyof typeof dept] ?? "#888"} />
        ))}
      </Sway>

      <ContactShadows position={[0, 0.006, 0]} scale={60} far={6} blur={2.2} opacity={pal.shadowOpacity} resolution={1024} color={pal.shadow} />
      <Fit width={width} depth={depth} maxTop={maxTop} />
      {!showcase && (
        <OrbitControls
          makeDefault
          enablePan={false}
          enableDamping
          dampingFactor={0.08}
          minPolarAngle={0.35}
          maxPolarAngle={1.18}
          minAzimuthAngle={-0.9}
          maxAzimuthAngle={0.9}
          minDistance={8}
          maxDistance={56}
        />
      )}
    </Canvas>
  );
}

function useReducedMotion() {
  const [r, setR] = useState(() => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const m = matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setR(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return r;
}

function Sway({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (g.current) g.current.rotation.y = enabled ? Math.sin(clock.elapsedTime * 0.22) * 0.22 : 0;
  });
  return <group ref={g}>{children}</group>;
}

/** Frame the whole org whenever its size changes. */
function Fit({ width, depth, maxTop }: { width: number; depth: number; maxTop: number }) {
  const { camera, size } = useThree();
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const aspect = size.width / Math.max(1, size.height);
    const vfov = (cam.fov * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    const elev = 0.62; // ~32° above the floor
    const needW = (width + 2.6) / 2 / Math.tan(hfov / 2);
    // Visible height: the floor's depth seen at an angle, plus the tallest pedestal and its nameplate.
    const needD = (depth * Math.sin(elev) + (maxTop + 3.2) * Math.cos(elev) + 1.2) / 2 / Math.tan(vfov / 2);
    const dist = Math.min(52, Math.max(9, needW, needD));
    const ty = 0.4 + maxTop * 0.55;
    const dir = new THREE.Vector3(0, Math.sin(elev), Math.cos(elev));
    cam.position.copy(dir.multiplyScalar(dist)).add(new THREE.Vector3(0, ty, 0));
    cam.lookAt(0, ty, 0);
    if (controls) {
      controls.target.set(0, ty, 0);
      controls.update();
    }
  }, [camera, controls, width, depth, maxTop, size.width, size.height]);
  return null;
}

function Studio({ pal }: { pal: Palette }) {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <planeGeometry args={[200, 200]} />
        <meshBasicMaterial color={pal.ground} />
      </mesh>
      <Grid
        position={[0, 0.002, 0]}
        args={[80, 80]}
        cellSize={SLOT}
        cellThickness={0.6}
        cellColor={pal.gridCell}
        sectionSize={SLOT * 4}
        sectionThickness={1}
        sectionColor={pal.gridSection}
        fadeDistance={60}
        fadeStrength={1.6}
        infiniteGrid
      />
    </group>
  );
}
const SLOT = 1.275;

// ───────────────────────────── station: pedestal + figure + nameplate

const Station = memo(function Station({
  p,
  selected,
  onSelect,
  bubbleMs,
  reduced,
  labels,
  pal,
  color,
}: {
  p: Placed;
  pal: Palette;
  color: string;
  selected: boolean;
  onSelect?: (id: string) => void;
  bubbleMs: number;
  reduced: boolean;
  labels: boolean;
}) {
  const [hover, setHover] = useState(false);
  const ring = useRef<THREE.Mesh>(null);
  const disc = useRef<THREE.MeshStandardMaterial>(null);
  const pulseAt = useRef<number | null>(null);
  const lastUpdate = useRef(p.updateId);
  const isCeo = p.id === CEO_ID;
  const status = p.live ? pal.live : p.done ? pal.done : pal.clayDark;

  useEffect(() => {
    if (p.updateId && p.updateId !== lastUpdate.current) pulseAt.current = performance.now();
    lastUpdate.current = p.updateId;
  }, [p.updateId]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (disc.current) disc.current.emissiveIntensity = p.live && !reduced ? 0.55 + Math.sin(t * 3.2) * 0.25 : p.live ? 0.6 : p.done ? 0.18 : 0;
    if (ring.current) {
      const m = ring.current.material as THREE.MeshBasicMaterial;
      const since = pulseAt.current ? (performance.now() - pulseAt.current) / 1000 : 99;
      if (since < 1.4 && !reduced) {
        const k = since / 1.4;
        ring.current.visible = true;
        ring.current.scale.setScalar(1 + k * 1.1);
        m.opacity = 0.55 * (1 - k);
      } else ring.current.visible = selected || hover;
      if (since >= 1.4 || reduced) {
        ring.current.scale.setScalar(1);
        m.opacity = selected ? 0.9 : 0.45;
      }
    }
  });

  const fresh = p.updateTs && p.updateText && Date.now() - p.updateTs < bubbleMs;
  const click = onSelect ? () => onSelect(p.id) : undefined;

  return (
    <group position={[p.x, 0, p.z]}>
      {/* terrace column */}
      <RoundedBox
        args={[1.7, p.top, 1.7]}
        radius={0.16}
        smoothness={4}
        position={[0, p.top / 2, 0]}
        castShadow
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          click?.();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHover(true);
          if (click) document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          setHover(false);
          document.body.style.cursor = "";
        }}
      >
        <meshStandardMaterial color={pal.clay} roughness={0.92} />
      </RoundedBox>
      {/* department band on the front face */}
      <mesh position={[0, Math.max(0.12, p.top - 0.14), 0.851]}>
        <planeGeometry args={[0.9, 0.07]} />
        <meshStandardMaterial color={color} roughness={0.8} />
      </mesh>
      {/* status disc */}
      <mesh position={[0, p.top + 0.02, 0]} receiveShadow>
        <cylinderGeometry args={[0.62, 0.62, 0.04, 48]} />
        <meshStandardMaterial ref={disc} color={status} emissive={status} emissiveIntensity={0} roughness={0.7} />
      </mesh>
      {/* selection / update ring */}
      <mesh ref={ring} position={[0, p.top + 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[0.7, 0.76, 64]} />
        <meshBasicMaterial color={p.live ? pal.live : pal.accent} transparent opacity={0.45} depthWrite={false} />
      </mesh>
      <Figure color={color} y={p.top + 0.04} live={p.live} scale={isCeo ? 1.08 : p.parentId === CEO_ID ? 1.04 : 1} reduced={reduced} desk={!isCeo} pal={pal} />

      {labels && (
      <Html position={[0, p.top + 1.72, 0]} center className="three-html" zIndexRange={[10, 1]}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, width: 200, transform: "translateY(-50%)" }}>
          {fresh && (
            <button
              className="hit"
              onClick={click}
              style={{
                all: "unset",
                cursor: click ? "pointer" : "default",
                maxWidth: 210,
                padding: "7px 10px",
                borderRadius: 10,
                background: pal.bubble,
                boxShadow: `0 1px 2px rgba(${pal.plateShadow},.1), 0 10px 22px -10px rgba(${pal.plateShadow},.45)`,
                fontSize: 12.5,
                lineHeight: 1.35,
                color: pal.text,
                display: "block",
                animation: "bubble-in 420ms cubic-bezier(.16,1,.3,1)",
              }}
            >
              <span style={{ display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                {p.updateText?.replace(/ \(\d+ steps this minute\)/, "")}
              </span>
            </button>
          )}
          <button
            className="hit"
            onClick={click}
            aria-label={`${p.name}, ${p.title}: ${p.line}`}
            title={p.line}
            style={{
              all: "unset",
              cursor: click ? "pointer" : "default",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              padding: "4px 9px 5px",
              borderRadius: 9,
              background: selected ? pal.plateSel : pal.plate,
              boxShadow: selected ? `0 0 0 1.5px ${pal.accent}, 0 8px 18px -10px rgba(${pal.plateShadow},.45)` : `0 1px 2px rgba(${pal.plateShadow},.08), 0 6px 14px -8px rgba(${pal.plateShadow},.35)`,
              whiteSpace: "nowrap",
              lineHeight: 1.2,
            }}
          >
            <span style={{ fontSize: 13, fontWeight: 700, color: pal.text, display: "flex", alignItems: "center", gap: 5 }}>
              <span style={{ width: 6, height: 6, borderRadius: 9, flex: "none", background: p.live ? pal.live : p.done ? pal.done : pal.idleDot }} />
              {p.name}
            </span>
            <span style={{ fontSize: 11.5, color: pal.muted }}>{p.title}</span>
            {(p.live || hover || selected) && (
              <span style={{ fontSize: 11.5, color: p.live ? pal.liveInk : p.done ? pal.doneInk : pal.faint, maxWidth: 150, overflow: "hidden", textOverflow: "ellipsis", marginTop: 1 }}>{p.line}</span>
            )}
          </button>
        </div>
      </Html>
      )}
    </group>
  );
});

/** A clay figure at a small desk. Bobs gently while a turn is running. */
function Figure({ color, y, live, scale, reduced, desk, pal }: { color: string; y: number; live: boolean; scale: number; reduced: boolean; desk: boolean; pal: Palette }) {
  const head = useRef<THREE.Mesh>(null);
  const body = useRef<THREE.Group>(null);
  const screen = useRef<THREE.MeshStandardMaterial>(null);
  const phase = useMemo(() => Math.random() * Math.PI * 2, []);
  const skin = useMemo(() => new THREE.Color(color).lerp(new THREE.Color(pal.skinMix), 0.72).getStyle(), [color, pal.skinMix]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime + phase;
    const k = live && !reduced ? 1 : 0;
    if (head.current) {
      head.current.position.y = 1.12 + Math.sin(t * 4.2) * 0.018 * k;
      head.current.rotation.z = Math.sin(t * 1.3) * 0.08 * k;
      head.current.rotation.x = 0.12 * k;
    }
    if (body.current) body.current.rotation.x = 0.06 * k;
    if (screen.current) screen.current.emissiveIntensity = live ? 0.9 + Math.sin(t * 9) * 0.08 * k : 0.05;
  });
  return (
    <group position={[0, y, -0.12]} scale={scale}>
      <group ref={body}>
        <mesh position={[0, 0.48, 0]} castShadow>
          <capsuleGeometry args={[0.27, 0.36, 8, 20]} />
          <meshStandardMaterial color={color} roughness={0.85} />
        </mesh>
      </group>
      <mesh ref={head} position={[0, 1.12, 0]} castShadow>
        <sphereGeometry args={[0.235, 32, 24]} />
        <meshStandardMaterial color={skin} roughness={0.9} />
      </mesh>
      {desk && (
        <group position={[0, 0, 0.5]}>
          <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.78, 0.06, 0.4]} />
            <meshStandardMaterial color={pal.desk} roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.21, 0]} castShadow>
            <boxGeometry args={[0.08, 0.42, 0.08]} />
            <meshStandardMaterial color={pal.clayDark} roughness={0.9} />
          </mesh>
          {/* laptop */}
          <mesh position={[0, 0.465, 0.02]} castShadow>
            <boxGeometry args={[0.42, 0.025, 0.28]} />
            <meshStandardMaterial color={pal.laptop} roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.6, -0.11]} rotation={[-0.32, Math.PI, 0]}>
            <planeGeometry args={[0.42, 0.27]} />
            <meshStandardMaterial ref={screen} color={live ? pal.screenOn : pal.screenOff} emissive={pal.live} emissiveIntensity={0.05} side={THREE.DoubleSide} roughness={0.5} />
          </mesh>
        </group>
      )}
    </group>
  );
}

/** Reporting line from a report to their manager. A dot travels up it when the report posts an update. */
function Link({ from, to, pulseKey, reduced, pal }: { from: Placed; to: Placed; pulseKey?: string; reduced: boolean; pal: Palette }) {
  const a = useMemo(() => new THREE.Vector3(from.x, from.top + 0.06, from.z - 0.62), [from.x, from.top, from.z]);
  const b = useMemo(() => new THREE.Vector3(to.x, to.top + 0.06, to.z + 0.62), [to.x, to.top, to.z]);
  const mid = useMemo(() => new THREE.Vector3((a.x + b.x) / 2, Math.max(a.y, b.y) + 0.55, (a.z + b.z) / 2), [a, b]);
  const curve = useMemo(() => new THREE.QuadraticBezierCurve3(a, mid, b), [a, mid, b]);
  const dot = useRef<THREE.Mesh>(null);
  const start = useRef<number | null>(null);
  const seen = useRef(pulseKey);
  useEffect(() => {
    if (pulseKey && pulseKey !== seen.current) start.current = performance.now();
    seen.current = pulseKey;
  }, [pulseKey]);
  useFrame(() => {
    if (!dot.current) return;
    const k = start.current ? (performance.now() - start.current) / 1300 : 2;
    if (k >= 1 || reduced) {
      dot.current.visible = false;
      return;
    }
    dot.current.visible = true;
    const e = 1 - Math.pow(1 - k, 3);
    dot.current.position.copy(curve.getPoint(e));
  });
  return (
    <group>
      <QuadraticBezierLine start={a} end={b} mid={mid} color={pal.accent} lineWidth={1.6} transparent opacity={0.6} />
      <mesh ref={dot} visible={false}>
        <sphereGeometry args={[0.085, 16, 12]} />
        <meshBasicMaterial color={from.live ? pal.live : pal.accent} />
      </mesh>
    </group>
  );
}
