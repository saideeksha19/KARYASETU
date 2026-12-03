import { useEffect, type RefObject } from 'react';
import * as THREE from 'three';

/**
 * Builds the hero's architectural backdrop with Three.js. The scene only exists
 * on desktop widths and is torn down on unmount or when the viewport drops below
 * the breakpoint, so no render loop survives a route change. Rendering pauses
 * when the canvas is offscreen or the tab is hidden, and is skipped entirely for
 * reduced-motion visitors.
 */
export function useArchitectureScene(rootRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = rootRef.current;
    const canvas = root?.querySelector<HTMLCanvasElement>('#heroArchCanvas');
    if (!root || !canvas) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const desktop = window.matchMedia('(min-width: 1024px)');
    let teardown: (() => void) | undefined;

    const buildScene = () => {
      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
      } catch {
        // A blocked WebGL context should degrade quietly, not break the page.
        canvas.hidden = true;
        return undefined;
      }
      canvas.hidden = false;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setClearColor(0x000000, 0);
      renderer.setSize(1, 1, false);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
      camera.position.set(1.6, 2.2, 13);
      camera.lookAt(0, 0.6, 0);

      const group = new THREE.Group();
      group.position.y = -0.4;
      group.rotation.y = -0.42;
      scene.add(group);

      const disposables: Array<{ dispose: () => void }> = [];

      const edgeBox = (
        width: number,
        height: number,
        depth: number,
        x: number,
        z: number,
        color: number,
        opacity: number
      ) => {
        const geometry = new THREE.BoxGeometry(width, height, depth);
        const edges = new THREE.EdgesGeometry(geometry);
        const material = new THREE.LineBasicMaterial({
          color,
          transparent: true,
          opacity,
        });
        const mesh = new THREE.LineSegments(edges, material);
        mesh.position.set(x, height / 2 - 1.9, z);
        group.add(mesh);
        disposables.push(geometry, edges, material);
      };

      // Architectural massing: stacked navy volumes with gold structural accents.
      edgeBox(2.1, 3.1, 2.1, -3.4, -0.4, 0x243b63, 0.55);
      edgeBox(1.5, 4.4, 1.5, -1.2, 0.9, 0x101b35, 0.42);
      edgeBox(2.4, 2.2, 2.4, 1.6, -1.1, 0x324e7b, 0.5);
      edgeBox(1.2, 3.6, 1.2, 3.5, 0.6, 0x243b63, 0.38);
      edgeBox(3.4, 0.32, 3.4, 0.2, -1.4, 0xf2c94c, 0.55);

      // Concentric gold orbit rings add depth without visual noise.
      for (let index = 0; index < 3; index += 1) {
        const geometry = new THREE.RingGeometry(
          4.2 + index * 1.15,
          4.23 + index * 1.15,
          96
        );
        const material = new THREE.MeshBasicMaterial({
          color: index === 1 ? 0xf2c94c : 0x101b35,
          transparent: true,
          opacity: 0.2 - index * 0.04,
          side: THREE.DoubleSide,
        });
        const ring = new THREE.Mesh(geometry, material);
        ring.rotation.x = -Math.PI / 2.35;
        ring.position.y = -1.85;
        group.add(ring);
        disposables.push(geometry, material);
      }

      const grid = new THREE.GridHelper(26, 26, 0x243b63, 0xe8edf5);
      grid.position.y = -1.95;
      const gridMaterials = Array.isArray(grid.material) ? grid.material : [grid.material];
      for (const material of gridMaterials) {
        material.transparent = true;
        material.opacity = 0.28;
      }
      group.add(grid);
      disposables.push(grid);

      const resize = () => {
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        if (width === 0 || height === 0) return;
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
      };
      resize();

      const resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(canvas);
      // The observer can miss the transition from display:none to block during a
      // breakpoint change, so confirm the size on the next painted frame.
      const initialResize = window.requestAnimationFrame(resize);

      let frame = 0;
      let visible = true;

      const renderFrame = () => {
        frame = 0;
        if (!visible || document.hidden) return;
        group.rotation.y += 0.0016;
        group.rotation.x = Math.sin(performance.now() * 0.00012) * 0.03;
        renderer.render(scene, camera);
        frame = window.requestAnimationFrame(renderFrame);
      };

      const start = () => {
        if (frame || !visible || document.hidden) return;
        frame = window.requestAnimationFrame(renderFrame);
      };
      const stop = () => {
        if (frame) window.cancelAnimationFrame(frame);
        frame = 0;
      };

      const intersection = new IntersectionObserver(
        (entries) => {
          visible = entries.some((entry) => entry.isIntersecting);
          if (visible) start();
          else stop();
        },
        { threshold: 0.01 }
      );
      intersection.observe(canvas);

      const onVisibilityChange = () => {
        if (document.hidden) stop();
        else start();
      };
      document.addEventListener('visibilitychange', onVisibilityChange);

      renderer.render(scene, camera);
      start();

      return () => {
        stop();
        window.cancelAnimationFrame(initialResize);
        intersection.disconnect();
        resizeObserver.disconnect();
        document.removeEventListener('visibilitychange', onVisibilityChange);
        for (const disposable of disposables) {
          disposable.dispose();
        }
        group.clear();
        scene.clear();
        renderer.dispose();
        renderer.forceContextLoss();
      };
    };

    // The renderer is created at most once per mount. Tearing it down on a
    // breakpoint change and recreating it on the same canvas can leave a lost
    // WebGL context, so smaller viewports simply hide it (CSS + the
    // IntersectionObserver pause the loop) until the desktop layout returns.
    const sync = () => {
      if (teardown) return;
      if (reduceMotion) {
        canvas.hidden = true;
        return;
      }
      if (!desktop.matches) return;
      teardown = buildScene();
    };

    sync();
    desktop.addEventListener('change', sync);
    // Some embedded browsers miss MediaQueryList change events; a resize
    // listener keeps the desktop-only scene in sync with the real viewport.
    window.addEventListener('resize', sync);

    return () => {
      desktop.removeEventListener('change', sync);
      window.removeEventListener('resize', sync);
      teardown?.();
      teardown = undefined;
    };
  }, [rootRef]);
}
