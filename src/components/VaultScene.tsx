import { Component, Suspense, type ReactNode } from 'react'
import { Canvas } from '@react-three/fiber'
import { ContactShadows, Environment, RoundedBox } from '@react-three/drei'
import * as THREE from 'three'

class SceneErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? <VaultFallback /> : this.props.children }
}

function supportsWebGL() {
  try {
    const canvas = document.createElement('canvas')
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'))
  } catch {
    return false
  }
}

function VaultFallback() {
  return (
    <div className="vault-fallback" aria-label="Vault entrance preview">
      <div className="vault-frame">
        <div className="vault-door"><span /><span /><span /></div>
      </div>
    </div>
  )
}

function VaultGeometry() {
  const metal = new THREE.MeshStandardMaterial({ color: '#252b3b', roughness: 0.38, metalness: 0.82 })
  const darkMetal = new THREE.MeshStandardMaterial({ color: '#151a27', roughness: 0.48, metalness: 0.72 })
  const violet = new THREE.MeshStandardMaterial({ color: '#8170f5', emissive: '#8170f5', emissiveIntensity: 0.08, roughness: 0.32, metalness: 0.5 })

  return (
    <group position={[0, -0.15, 0]}>
      <RoundedBox args={[4.9, 3.5, 0.28]} radius={0.08} smoothness={4} position={[0, 0.15, -1]} material={darkMetal} />
      <RoundedBox args={[3.8, 2.85, 0.34]} radius={0.06} smoothness={4} position={[0, 0.1, -0.78]} material={metal} />
      <RoundedBox args={[3.05, 2.22, 0.18]} radius={0.04} smoothness={4} position={[0, 0.05, -0.55]} material={darkMetal} />
      <mesh position={[0, 0.05, -0.38]}>
        <circleGeometry args={[1.02, 64]} />
        <meshStandardMaterial color="#1e2433" roughness={0.34} metalness={0.76} />
      </mesh>
      <mesh position={[0, 0.05, -0.35]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.02, 0.045, 12, 64]} />
        <primitive object={violet} attach="material" />
      </mesh>
      {[0, 60, 120, 180, 240, 300].map((angle) => (
        <mesh key={angle} position={[Math.cos(angle * Math.PI / 180) * 1.02, 0.05 + Math.sin(angle * Math.PI / 180) * 1.02, -0.28]} rotation={[0, 0, angle * Math.PI / 180]}>
          <boxGeometry args={[0.12, 0.34, 0.08]} />
          <primitive object={metal} attach="material" />
        </mesh>
      ))}
      <mesh position={[0, -1.65, -0.2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[7, 4]} />
        <meshStandardMaterial color="#101321" roughness={0.54} metalness={0.18} />
      </mesh>
    </group>
  )
}

export function VaultScene({ variant = 0 }: { variant?: number }) {
  if (typeof window === 'undefined' || !supportsWebGL()) return <VaultFallback />

  return (
    <SceneErrorBoundary>
      <div className={`vault-canvas vault-variant-${variant}`} aria-label="Architectural vault entrance visualization">
        <Canvas
          dpr={[1, 1.5]}
          camera={{ position: [0, 0.25, 6.1], fov: 34 }}
          gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
          shadows
        >
          <Suspense fallback={null}>
            <ambientLight intensity={0.45} />
            <directionalLight position={[3, 4, 5]} intensity={1.8} color="#d9ecf2" />
            <pointLight position={[-3, 1.5, 2]} intensity={0.7} color="#8170f5" />
            <VaultGeometry />
            <Environment preset="city" />
            <ContactShadows position={[0, -1.68, 0]} opacity={0.42} scale={6} blur={2.2} far={3} />
          </Suspense>
        </Canvas>
      </div>
    </SceneErrorBoundary>
  )
}
