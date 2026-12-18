import type { Locale } from '../site'

// A single projected browser plane repeated at three heights.
export function Stack({ zh }: Locale) {
  const layers = [
    { id: 'spa', y: 184, fill: 'url(#ink)', edge: '#141519', label: 'SPA' },
    { id: 'hydrate', y: 92, fill: 'url(#orange)', edge: '#c9370a', label: zh ? '按页水合' : 'Hydration' },
    { id: 'html', y: 0, fill: 'url(#page)', edge: '#b9bdc2', label: zh ? '静态 HTML' : 'Static HTML' },
  ]
  return (
    <svg
      className="stack"
      viewBox="0 0 565 458"
      aria-label={
        zh
          ? '静态 HTML、按页水合和 SPA 三层页面'
          : 'Three layers of one build: static HTML, hydration and SPA'
      }
      role="img"
    >
      <defs>
        <linearGradient id="page" x2=".65" y2="1">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#f6f7f9" />
        </linearGradient>
        <linearGradient id="ink" x2=".2" y2="1">
          <stop stopColor="#15181c" />
          <stop offset="1" stopColor="#373a40" />
        </linearGradient>
        <linearGradient id="orange" x2=".4" y2="1">
          <stop stopColor="#fd4807" />
          <stop offset="1" stopColor="#ff7031" />
        </linearGradient>
        <pattern id="dot" width="16" height="16" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="1" fill="currentColor" opacity=".23" />
        </pattern>
        <radialGradient id="fade">
          <stop offset=".35" stopColor="white" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </radialGradient>
        <mask id="mesh">
          <rect width="100%" height="100%" fill="url(#fade)" />
        </mask>
        <filter id="shade" x="-50%" y="-60%" width="200%" height="250%">
          <feGaussianBlur stdDeviation="11" />
        </filter>
        <rect id="panel" width="260" height="180" rx="13" />
      </defs>
      <rect width="565" height="458" fill="url(#dot)" mask="url(#mesh)" />
      <g stroke="currentColor" opacity=".3">
        <path d="M79 60h12m-6-6v12m316-27h12m-6-6v12M38 391h12m-6-6v12m384-2h12m-6-6v12" />
      </g>
      {layers.map(({ id, y, fill, edge, label }) => (
        <g key={id} transform={'translate(0 ' + y + ')'}>
          <g transform="matrix(.98 -.415 .88 .5 35 139)">
            <use
              href="#panel"
              fill="#17161a"
              opacity={id === 'spa' ? '.2' : '.34'}
              transform="translate(-21 30)"
              filter="url(#shade)"
            />
            <use href="#panel" fill={edge} stroke={edge} strokeWidth="2" transform="translate(-4 5)" />
            <use href="#panel" fill={fill} stroke={id === 'html' ? '#aaaeb5' : edge} strokeWidth="1.5" />
            <path d="M0 29H260" stroke={id === 'html' ? '#c8cbd0' : '#ffffff55'} strokeWidth="1.5" />
            {[17, 28, 39].map((x) => (
              <circle key={x} cx={x} cy="15" r="3.6" fill={x === 17 ? '#ff5924' : '#c3c6cb'} />
            ))}
            {id === 'html' ? (
              <g>
                <rect x="75" y="10" width="119" height="10" rx="5" fill="#edeff1" />
                <rect x="18" y="46" width="95" height="77" rx="6" fill="#ffded0" />
                <circle cx="88" cy="66" r="10" fill="#ff6a2d" />
                <path d="M18 109 49 76Q53 72 57 76L98 123H24Q18 123 18 117Z" fill="#ff7842" />
                <path d="M53 123 84 93Q88 89 92 93L113 113V117Q113 123 107 123Z" fill="#f34c14" />
                <g fill="#d9dcdf">
                  <rect x="130" y="49" width="90" height="11" rx="3" fill="#292b31" />
                  {[72, 84, 96].map((v, i) => (
                    <rect key={v} x="130" y={v} rx="3" width={i === 2 ? 77 : 111} height="5" />
                  ))}
                  <rect x="130" y="111" width="51" height="12" rx="4" fill="#ff5b20" />
                  {[18, 95, 172].map((x) => (
                    <rect key={x} x={x} y="137" rx="4" width="70" height="26" fill="#e6e8ea" />
                  ))}
                </g>
              </g>
            ) : id === 'hydrate' ? (
              <g fill="none" stroke="white" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
                <path d="m37 115-15 13 15 13m34-26 15 13-15 13m-10-35-14 43" />
                <path d="M111 116h110m-110 16h67m11 0h47m-125 16h93" strokeWidth="6" opacity=".52" />
              </g>
            ) : (
              <g>
                <path d="M68 50v115" stroke="#55585f" />
                {[101, 119, 137, 155].map((y) => (
                  <rect
                    key={y}
                    x="16"
                    y={y}
                    width="35"
                    height="6"
                    rx="3"
                    fill={y === 119 ? '#ff662f' : '#737982'}
                  />
                ))}
                {[22, 37, 29, 50, 40, 61, 52, 72].map((h, i) => (
                  <rect
                    key={i}
                    x={88 + 19 * i}
                    y={156 - h}
                    width="12"
                    height={h}
                    rx="2"
                    fill={i === 6 ? '#ff692d' : '#777b83'}
                  />
                ))}
              </g>
            )}
          </g>
          {id !== 'spa' && (
            <path d="M42 148v74M190 232v73M441 127v76" stroke="#99999c" strokeDasharray="3 5" />
          )}
          <path d="M372 151h35l14 14h17" stroke="currentColor" strokeOpacity=".5" fill="none" />
          <circle
            cx="372"
            cy="151"
            r="4"
            stroke="var(--paper)"
            strokeWidth="1.5"
            fill={id === 'hydrate' ? '#ff541d' : 'var(--ink)'}
          />
          <text
            x="448"
            y="170"
            fontFamily="var(--mono)"
            fontWeight="600"
            fontSize="14"
            fill={id === 'hydrate' ? 'var(--hot)' : 'currentColor'}
          >
            {label}
          </text>
        </g>
      ))}
    </svg>
  )
}
