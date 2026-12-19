import React from 'react';
import type { WeatherKind } from '../services/worship/weather';

/**
 * Animated weather glyph for the worship card. Pure inline SVG +
 * CSS keyframes (index.css .wx-*), currentColor so it follows the
 * card theme/accent. Covers every Open-Meteo condition group:
 * clear day/night, partly cloudy, cloudy, fog, drizzle, rain,
 * heavy rain, snow, thunderstorm and hail. `animated=false`
 * (settings toggle) and prefers-reduced-motion both freeze it.
 */
const Cloud: React.FC<{ x?: number; y?: number; scale?: number; className?: string }> = ({
  x = 0, y = 0, scale = 1, className = '',
}) => (
  <path
    className={className}
    transform={`translate(${x} ${y}) scale(${scale})`}
    d="M17 34a8 8 0 0 1-.9-15.9A11 11 0 0 1 37.6 15 9.5 9.5 0 0 1 46 24.5 8.5 8.5 0 0 1 38 34Z"
    fill="currentColor"
    opacity="0.92"
  />
);

const Sun: React.FC<{ cx?: number; cy?: number; r?: number; animated: boolean }> = ({
  cx = 24, cy = 24, r = 9, animated,
}) => (
  <g className={animated ? 'wx-sun' : undefined} style={{ transformOrigin: `${cx}px ${cy}px` }}>
    {Array.from({ length: 8 }, (_, i) => {
      const a = (i * Math.PI) / 4;
      const x1 = cx + Math.cos(a) * (r + 3);
      const y1 = cy + Math.sin(a) * (r + 3);
      const x2 = cx + Math.cos(a) * (r + 7);
      const y2 = cy + Math.sin(a) * (r + 7);
      return (
        <line key={i} x1={x1} y1={y1} x2={x2} y2={y2}
          stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      );
    })}
    <circle cx={cx} cy={cy} r={r} fill="currentColor" />
  </g>
);

const Drops: React.FC<{ heavy?: boolean; animated: boolean }> = ({ heavy, animated }) => (
  <g stroke="currentColor" strokeWidth="3" strokeLinecap="round">
    {[16, 24, 32].map((x, i) => (
      <line
        key={x}
        className={animated ? 'wx-drop' : undefined}
        style={animated ? { animationDelay: `${i * 0.22}s` } : undefined}
        x1={x} y1={38} x2={x - 2.5} y2={heavy ? 47 : 44}
      />
    ))}
    {heavy && [20, 28].map((x, i) => (
      <line
        key={x}
        className={animated ? 'wx-drop' : undefined}
        style={animated ? { animationDelay: `${0.11 + i * 0.22}s` } : undefined}
        x1={x} y1={40} x2={x - 2.5} y2={48}
      />
    ))}
  </g>
);

export const WeatherAnimatedIcon: React.FC<{
  kind: WeatherKind;
  animated?: boolean;
  className?: string;
}> = ({ kind, animated = true, className = 'h-8 w-8' }) => (
  <svg
    viewBox="0 0 48 48"
    className={`${className} shrink-0 ${animated ? '' : 'wx-static'}`}
    aria-hidden="true"
    focusable="false"
    data-weather-kind={kind}
  >
    {kind === 'clear-day' && <Sun animated={animated} />}
    {kind === 'clear-night' && (
      <g>
        <path
          className={animated ? 'wx-moon' : undefined}
          d="M34 6a17 17 0 1 0 8 26A19 19 0 0 1 34 6Z"
          fill="currentColor"
        />
        {[[36, 10], [42, 18], [31, 4]].map(([x, y], i) => (
          <circle
            key={i} cx={x} cy={y} r={i === 0 ? 2 : 1.5} fill="currentColor"
            className={animated ? 'wx-star' : undefined}
            style={animated ? { animationDelay: `${i * 0.5}s` } : undefined}
          />
        ))}
      </g>
    )}
    {kind === 'partly-cloudy' && (
      <g>
        <Sun cx={17} cy={16} r={7} animated={animated} />
        <Cloud x={4} y={10} scale={0.88} className={animated ? 'wx-cloud-drift' : undefined} />
      </g>
    )}
    {kind === 'cloudy' && (
      <g>
        <Cloud x={-3} y={-4} scale={0.82} className={animated ? 'wx-cloud-drift-slow' : undefined} />
        <Cloud x={5} y={9} scale={0.92} className={animated ? 'wx-cloud-drift' : undefined} />
      </g>
    )}
    {kind === 'fog' && (
      <g>
        <Cloud x={1} y={-3} scale={0.95} className={animated ? 'wx-cloud-drift-slow' : undefined} />
        <g stroke="currentColor" strokeWidth="3" strokeLinecap="round">
          {[38, 43].map((y, i) => (
            <line
              key={y} x1={12} y1={y} x2={36} y2={y}
              className={animated ? 'wx-fog-line' : undefined}
              style={animated ? { animationDelay: `${i * 0.6}s` } : undefined}
            />
          ))}
        </g>
      </g>
    )}
    {(kind === 'drizzle' || kind === 'rain' || kind === 'heavy-rain') && (
      <g>
        <Cloud x={1} y={-5} scale={0.95} className={animated ? 'wx-cloud-drift-slow' : undefined} />
        <Drops heavy={kind === 'heavy-rain'} animated={animated} />
        {kind === 'drizzle' && (
          <g fill="currentColor">
            {[20, 28].map((x, i) => (
              <circle key={x} cx={x} cy={45} r="1.8"
                className={animated ? 'wx-drop' : undefined}
                style={animated ? { animationDelay: `${0.3 + i * 0.25}s` } : undefined} />
            ))}
          </g>
        )}
      </g>
    )}
    {kind === 'snow' && (
      <g>
        <Cloud x={1} y={-5} scale={0.95} className={animated ? 'wx-cloud-drift-slow' : undefined} />
        <g stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
          {[15, 24, 33].map((x, i) => (
            <g
              key={x}
              className={animated ? 'wx-flake' : undefined}
              style={animated ? { animationDelay: `${i * 0.45}s` } : undefined}
            >
              <line x1={x - 3} y1={42} x2={x + 3} y2={42} />
              <line x1={x} y1={39} x2={x} y2={45} />
              <line x1={x - 2.2} y1={39.8} x2={x + 2.2} y2={44.2} />
              <line x1={x + 2.2} y1={39.8} x2={x - 2.2} y2={44.2} />
            </g>
          ))}
        </g>
      </g>
    )}
    {(kind === 'thunderstorm' || kind === 'hail') && (
      <g>
        <Cloud x={1} y={-6} scale={0.95} className={animated ? 'wx-cloud-drift-slow' : undefined} />
        <path
          className={animated ? 'wx-bolt' : undefined}
          d="M26 30 17 43h6l-3 5 11-14h-7l4-4Z"
          fill="currentColor"
        />
        {kind === 'hail' && (
          <g fill="currentColor">
            {[13, 36].map((x, i) => (
              <circle key={x} cx={x} cy={42} r="2.4"
                className={animated ? 'wx-drop' : undefined}
                style={animated ? { animationDelay: `${i * 0.3}s` } : undefined} />
            ))}
          </g>
        )}
      </g>
    )}
  </svg>
);
