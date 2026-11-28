import React from 'react';

export default function Logo({ size = 40, showText = true, className = '' }) {
  return (
    <div className={`flex items-center gap-3 ${className}`} style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
      <div 
        style={{
          width: `${size}px`,
          height: `${size}px`,
          position: 'relative',
          borderRadius: '50%',
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--brand-blush)',
          border: '1px solid var(--card-border)',
          boxShadow: '0 2px 8px var(--shadow)',
          padding: '0px'
        }}
      >
        <img 
          src="/logo.png" 
          alt="My IDE" 
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            transform: 'scale(1.25)',
            transformOrigin: 'center'
          }}
        />
      </div>
      {showText && (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <span 
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: '1.25rem',
              fontWeight: 600,
              letterSpacing: '-0.02em',
              color: 'var(--foreground)',
              lineHeight: 1.15
            }}
          >
            My IDE
          </span>
          <span 
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: '0.7rem',
              fontWeight: 400,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: 'var(--text-muted)'
            }}
          >
            Learning Platform
          </span>
        </div>
      )}
    </div>
  );
}
