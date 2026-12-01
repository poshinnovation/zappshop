"use client";

import { Float, MeshDistortMaterial, RoundedBox, Sparkles } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Group } from "three";

function Rig({ children }: { children: React.ReactNode }) {
  const ref = useRef<Group>(null);
  useFrame((state, delta) => {
    if (!ref.current) return;
    // Ease the whole scene toward the pointer for a subtle 3D parallax.
    const { x, y } = state.pointer;
    ref.current.rotation.y += (x * 0.35 - ref.current.rotation.y) * Math.min(1, delta * 2.5);
    ref.current.rotation.x += (-y * 0.2 - ref.current.rotation.x) * Math.min(1, delta * 2.5);
  });
  return <group ref={ref}>{children}</group>;
}

function QrCard() {
  // A floating "QR table card" built from small cubes.
  const cells: [number, number][] = [];
  const pattern = [
    "1110111",
    "1010101",
    "1110111",
    "0001000",
    "1101011",
    "0110110",
    "1011101",
  ];
  pattern.forEach((row, r) => row.split("").forEach((c, col) => c === "1" && cells.push([col, r])));
  return (
    <group>
      <RoundedBox args={[1.9, 2.5, 0.12]} radius={0.12} smoothness={4}>
        <meshPhysicalMaterial color="#ffffff" roughness={0.25} clearcoat={1} clearcoatRoughness={0.15} />
      </RoundedBox>
      <group position={[-0.63, 0.75, 0.08]}>
        {cells.map(([x, y]) => (
          <mesh key={`${x}-${y}`} position={[x * 0.21, -y * 0.21, 0]}>
            <boxGeometry args={[0.18, 0.18, 0.06]} />
            <meshStandardMaterial color="#1e293b" />
          </mesh>
        ))}
      </group>
      <mesh position={[0, -0.95, 0.08]}>
        <boxGeometry args={[1.3, 0.22, 0.04]} />
        <meshStandardMaterial color="#f472b6" emissive="#f472b6" emissiveIntensity={0.35} />
      </mesh>
    </group>
  );
}

export default function Scene3D() {
  return (
    <Canvas dpr={[1, 1.75]} camera={{ position: [0, 0, 7], fov: 42 }} gl={{ antialias: true, alpha: true }}>
      <ambientLight intensity={0.7} />
      <directionalLight position={[4, 6, 5]} intensity={1.6} />
      <pointLight position={[-5, -2, 3]} intensity={30} color="#f472b6" />
      <pointLight position={[5, 3, 2]} intensity={30} color="#9333ea" />
      <Rig>
        <Float speed={1.6} rotationIntensity={0.6} floatIntensity={1.2}>
          <mesh position={[0.4, 0.3, -2.6]} scale={2.1}>
            <icosahedronGeometry args={[1, 24]} />
            <MeshDistortMaterial color="#f472b6" distort={0.38} speed={1.8} roughness={0.15} metalness={0.15} />
          </mesh>
        </Float>
        <Float speed={2.2} rotationIntensity={1.4} floatIntensity={1.6}>
          <mesh position={[-1.3, 2.0, -0.6]} rotation={[0.6, 0.3, 0]} scale={0.8}>
            <torusGeometry args={[0.62, 0.24, 32, 96]} />
            <meshPhysicalMaterial color="#9333ea" roughness={0.12} metalness={0.3} clearcoat={1} />
          </mesh>
        </Float>
        <Float speed={1.4} rotationIntensity={0.5} floatIntensity={0.9}>
          <group position={[1.55, -1.2, 0.4]} rotation={[-0.15, -0.5, -0.1]} scale={0.55}>
            <QrCard />
          </group>
        </Float>
        <Float speed={2.8} rotationIntensity={2} floatIntensity={2}>
          <mesh position={[-1.5, -2.1, 0.3]}>
            <octahedronGeometry args={[0.38]} />
            <meshPhysicalMaterial color="#d8b4fe" roughness={0.1} clearcoat={1} />
          </mesh>
        </Float>
        <Float speed={2.4} rotationIntensity={1.2} floatIntensity={1.8}>
          <mesh position={[2.4, 2.0, -0.4]}>
            <sphereGeometry args={[0.32, 48, 48]} />
            <meshPhysicalMaterial color="#f9a8d4" roughness={0.05} clearcoat={1} />
          </mesh>
        </Float>
        <Sparkles count={60} scale={[9, 6, 3]} size={2.4} speed={0.4} color="#c084fc" />
      </Rig>
    </Canvas>
  );
}
