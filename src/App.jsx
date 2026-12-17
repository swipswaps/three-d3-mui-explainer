import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Chip,
  Container,
  Paper,
  Slider,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography
} from '@mui/material';
import * as d3 from 'd3';
import * as THREE from 'three';

const SCENARIOS = {
  thermal: {
    title: 'Heat Recovery & Airflow Explainer',
    unit: 'W',
    items: [
      { id: 'intake', label: 'Exhaust Intake', base: 36, height: 1.2, note: 'Warm exhaust stream entering exchange core.' },
      { id: 'core', label: 'Core Transfer', base: 54, height: 2.1, note: 'Sensible/latent heat transfer across core.' },
      { id: 'condensate', label: 'Condensate Drain', base: 20, height: 0.9, note: 'Moisture removal and drainage path.' },
      { id: 'supply', label: 'Conditioned Return', base: 45, height: 1.6, note: 'Tempered supply stream returned to space.' }
    ]
  },
  kinetic: {
    title: 'Kinetic Harvester Mechanics Explainer',
    unit: 'mJ',
    items: [
      { id: 'impulse', label: 'Motion Impulse', base: 44, height: 1.6, note: 'Input mechanical impulse from motion.' },
      { id: 'transducer', label: 'Transducer Deflection', base: 60, height: 2.2, note: 'Electromechanical conversion stroke.' },
      { id: 'rectifier', label: 'Rectifier Stage', base: 32, height: 1.1, note: 'AC-to-DC conditioning and diode drop.' },
      { id: 'buffer', label: 'Storage Capacitor', base: 28, height: 1.0, note: 'Energy buffered for regulated load.' }
    ]
  },
  telemetry: {
    title: 'Link & SQLite Contention Explainer',
    unit: 'ms',
    items: [
      { id: 'link', label: 'Link Jitter', base: 18, height: 1.0, note: 'Wireless link queue and retry variance.' },
      { id: 'wal', label: 'WAL Lock Wait', base: 46, height: 2.0, note: 'Write-ahead log contention under bursts.' },
      { id: 'checkpoint', label: 'WAL Checkpoint', base: 34, height: 1.5, note: 'Page flush from WAL into main DB.' },
      { id: 'query', label: 'Read Latency', base: 15, height: 0.9, note: 'Indexed read completion window.' }
    ]
  }
};

export default function App() {
  const [scenarioKey, setScenarioKey] = useState('thermal');
  const [scaleFactor, setScaleFactor] = useState(1.0);
  const [selectedId, setSelectedId] = useState('core');

  const svgRef = useRef(null);
  const hostRef = useRef(null);
  const sceneCtxRef = useRef(null);

  const scenario = SCENARIOS[scenarioKey] || SCENARIOS.thermal;
  const items = scenario.items;
  const barCount = items.length;

  const activeItem = useMemo(
    () => items.find((d) => d.id === selectedId) || items[0],
    [items, selectedId]
  );

  useEffect(() => {
    if (!items.some((it) => it.id === selectedId) && items[0]) {
      setSelectedId(items[0].id);
    }
  }, [items, selectedId]);

  useEffect(() => {
    const svgNode = svgRef.current;
    if (!svgNode) return;

    const width = 560;
    const height = 210;
    const margin = { top: 18, right: 16, bottom: 32, left: 48 };
    const maxDomain = Math.max(10, (d3.max(items, (d) => d.base * scaleFactor) || 10) * 1.15);

    const x = d3
      .scaleBand()
      .domain(items.map((d) => d.id))
      .range([margin.left, width - margin.right])
      .padding(0.25);

    const y = d3
      .scaleLinear()
      .domain([0, maxDomain])
      .range([height - margin.bottom, margin.top]);

    const svg = d3.select(svgNode);
    svg.selectAll('*').remove();
    svg.attr('viewBox', `0 0 ${width} ${height}`);

    svg
      .selectAll('rect')
      .data(items)
      .join('rect')
      .attr('x', (d) => x(d.id))
      .attr('y', (d) => y(d.base * scaleFactor))
      .attr('width', x.bandwidth())
      .attr('height', (d) => Math.max(0, height - margin.bottom - y(d.base * scaleFactor)))
      .attr('rx', 4)
      .attr('fill', (d) => (d.id === activeItem.id ? '#ffb74d' : '#4fc3f7'))
      .style('cursor', 'pointer')
      .on('click', (_, d) => setSelectedId(d.id));

    svg
      .append('g')
      .attr('transform', `translate(0,${height - margin.bottom})`)
      .call(d3.axisBottom(x).tickFormat((id) => items.find((d) => d.id === id)?.label || id));

    svg
      .append('g')
      .attr('transform', `translate(${margin.left},0)`)
      .call(d3.axisLeft(y).ticks(4));
  }, [items, scaleFactor, activeItem]);

  useEffect(() => {
    const mount = hostRef.current;
    if (!mount) return;

    const getSize = () => ({
      w: Math.max(280, mount.clientWidth || 560),
      h: 240
    });

    const initial = getSize();
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, initial.w / initial.h, 0.1, 100);
    camera.position.set(0, 2.8, 6.6);
    camera.lookAt(0, 1.1, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(initial.w, initial.h);
    mount.replaceChildren(renderer.domElement);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.5);
    dirLight.position.set(4, 6, 4);
    scene.add(dirLight);
    scene.add(new THREE.AmbientLight(0x4a4a4a));

    const bars = Array.from({ length: barCount }, (_, idx) => {
      const geo = new THREE.BoxGeometry(0.72, 1.0, 0.72);
      const mat = new THREE.MeshStandardMaterial({ color: 0x4fc3f7 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set((idx - (barCount - 1) / 2) * 1.25, 0.5, 0);
      scene.add(mesh);
      return { geo, mat, mesh };
    });

    sceneCtxRef.current = { renderer, camera, bars, getSize };

    const handleResize = () => {
      const next = getSize();
      camera.aspect = next.w / next.h;
      camera.updateProjectionMatrix();
      renderer.setSize(next.w, next.h);
    };

    window.addEventListener('resize', handleResize);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    if (observer) observer.observe(mount);

    let rafId = 0;
    const animate = () => {
      bars.forEach(({ mesh }) => {
        mesh.rotation.y += 0.005;
      });
      renderer.render(scene, camera);
      rafId = window.requestAnimationFrame(animate);
    };
    animate();

    return () => {
      if (observer) observer.disconnect();
      window.removeEventListener('resize', handleResize);
      window.cancelAnimationFrame(rafId);
      bars.forEach(({ geo, mat }) => {
        geo.dispose();
        mat.dispose();
      });
      renderer.dispose();
      sceneCtxRef.current = null;
    };
  }, [barCount]);

  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    ctx.bars.forEach(({ mesh, mat }, idx) => {
      const item = items[idx];
      if (!item) return;
      const h = Math.max(0.2, item.height * scaleFactor);
      mesh.scale.set(1, h, 1);
      mesh.position.y = h / 2;
      mat.color.setHex(item.id === activeItem.id ? 0xffb74d : 0x4fc3f7);
    });
  }, [items, scaleFactor, activeItem]);

  return (
    <Container maxWidth="md" sx={{ py: 3 }}>
      <Paper sx={{ p: 3 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={2} sx={{ mb: 2 }}>
          <Typography variant="h6">{scenario.title}</Typography>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={scenarioKey}
            onChange={(_, val) => {
              if (val) setScenarioKey(val);
            }}
          >
            <ToggleButton value="thermal">Heat Recovery</ToggleButton>
            <ToggleButton value="kinetic">Kinetic</ToggleButton>
            <ToggleButton value="telemetry">Link / SQLite</ToggleButton>
          </ToggleButtonGroup>
        </Stack>

        <Typography variant="body2" gutterBottom>
          Scale Multiplier: {scaleFactor.toFixed(1)}x
        </Typography>
        <Slider
          min={0.5}
          max={2.5}
          step={0.1}
          value={scaleFactor}
          onChange={(_, val) => setScaleFactor(Number(val))}
        />

        <Stack direction="row" spacing={1} flexWrap="wrap" sx={{ my: 1.5 }}>
          {items.map((item) => (
            <Chip
              key={item.id}
              label={`${item.label}: ${(item.base * scaleFactor).toFixed(1)} ${scenario.unit}`}
              color={item.id === activeItem.id ? 'warning' : 'default'}
              onClick={() => setSelectedId(item.id)}
            />
          ))}
        </Stack>

        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {activeItem.label}: {activeItem.note}
        </Typography>

        <Box sx={{ mb: 2 }}>
          <svg ref={svgRef} style={{ width: '100%', height: 'auto', display: 'block' }} />
        </Box>
        <Box ref={hostRef} sx={{ width: '100%', height: 240 }} />
      </Paper>
    </Container>
  );
}
