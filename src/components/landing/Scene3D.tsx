"use client";

import { Float, MeshDistortMaterial, RoundedBox, Sparkles } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Group, Mesh } from "three";

function Rig({ children }: { children: React.ReactNode }) {
  const ref = useRef<Group>(null);
  useFrame((state, delta) => {
    if (!ref.current) return;
    const { x, y } = state.pointer;
    const k = Math.min(1, delta * 2.5);
    ref.current.rotation.y += (x * 0.35 - ref.current.rotation.y) * k;
    ref.current.rotation.x += (-y * 0.2 - ref.current.rotation.x) * k;
  });
  return <group ref={ref}>{children}</group>;
}

function Spinner({ children, speed = 0.3 }: { children: React.ReactNode; speed?: number }) {
  const ref = useRef<Mesh>(null);
  useFrame((_, d) => {
    if (ref.current) {
      ref.current.rotation.x += d * speed;
      ref.current.rotation.y += d * speed * 1.3;
    }
  });
  return <mesh ref={ref}>{children}</mesh>;
}

function QrCard() {
  const pattern = ["1110111", "1010101", "1110111", "0001000", "1101011", "0110110", "1011101"];
  const cells: [number, number][] = [];
  pattern.forEach((row, r) => row.split("").forEach((c, col) => c === "1" && cells.push([col, r])));
  return (
    <group>
      <RoundedBox args={[1.9, 2.5, 0.12]} radius={0.12} smoothness={4}>
        <meshPhysicalMaterial color="#1a1030" roughness={0.3} clearcoat={1} emissive="#3b0a75" emissiveIntensity={0.25} />
      </RoundedBox>
      <group position={[-0.63, 0.75, 0.08]}>
        {cells.map(([x, y]) => (
          <mesh key={`${x}-${y}`} position={[x * 0.21, -y * 0.21, 0]}>
            <boxGeometry args={[0.18, 0.18, 0.06]} />
            <meshStandardMaterial color="#e9d5ff" emissive="#a855f7" emissiveIntensity={1.4} />
          </mesh>
        ))}
      </group>
      <mesh position={[0, -0.95, 0.08]}>
        <boxGeometry args={[1.3, 0.16, 0.04]} />
        <meshStandardMaterial color="#f472b6" emissive="#f472b6" emissiveIntensity={2.2} />
      </mesh>
    </group>
  );
}

export default function Scene3D() {
  return (
    <Canvas dpr={[1, 1.75]} camera={{ position: [0, 0, 7], fov: 42 }} gl={{ antialias: true, alpha: true }}>
      <ambientLight intensity={0.35} />
      <directionalLight position={[4, 6, 5]} intensity={1.1} color="#e9d5ff" />
      <pointLight position={[-4, -2, 3]} intensity={45} color="#9333ea" />
      <pointLight position={[4, 3, 2]} intensity={35} color="#a855f7" />
      <pointLight position={[0, -3, 2]} intensity={12} color="#f472b6" />
      <Rig>
        {/* Glowing purple core behind the phone */}
        <Float speed={1.4} rotationIntensity={0.5} floatIntensity={0.8}>
          <mesh position={[0.4, 0.3, -2.8]} scale={2.1}>
            <icosahedronGeometry args={[1, 24]} />
            <MeshDistortMaterial color="#6d28d9" emissive="#4c1d95" emissiveIntensity={0.6} distort={0.4} speed={1.6} roughness={0.2} metalness={0.3} />
          </mesh>
        </Float>
        {/* Neon wireframe rings */}
        <Float speed={2} rotationIntensity={1.2} floatIntensity={1.4}>
          <group position={[-1.4, 1.9, -0.6]} scale={0.85}>
            <Spinner speed={0.4}>
              <torusGeometry args={[0.7, 0.03, 16, 120]} />
              <meshBasicMaterial color="#c084fc" toneMapped={false} />
            </Spinner>
          </group>
        </Float>
        <Float speed={1.6} rotationIntensity={0.8} floatIntensity={1}>
          <group position={[2.4, 1.6, -1]}>
            <Spinner speed={0.25}>
              <icosahedronGeometry args={[0.55, 1]} />
              <meshBasicMaterial color="#a855f7" wireframe toneMapped={false} />
            </Spinner>
          </group>
        </Float>
        <Float speed={1.4} rotationIntensity={0.5} floatIntensity={0.9}>
          <group position={[1.6, -1.2, 0.4]} rotation={[-0.15, -0.5, -0.1]} scale={0.55}>
            <QrCard />
          </group>
        </Float>
        <Float speed={2.6} rotationIntensity={2} floatIntensity={2}>
          <mesh position={[-1.6, -2.0, 0.3]}>
            <octahedronGeometry args={[0.34]} />
            <meshPhysicalMaterial color="#d8b4fe" emissive="#9333ea" emissiveIntensity={0.5} roughness={0.1} clearcoat={1} />
          </mesh>
        </Float>
        {/* One small neon-pink accent */}
        <Float speed={3} rotationIntensity={1} floatIntensity={2.2}>
          <mesh position={[2.6, -2.1, 0.2]}>
            <sphereGeometry args={[0.12, 32, 32]} />
            <meshBasicMaterial color="#f472b6" toneMapped={false} />
          </mesh>
        </Float>
        <Sparkles count={70} scale={[9, 6, 3]} size={2.2} speed={0.4} color="#c084fc" />
      </Rig>
    </Canvas>
  );
}
