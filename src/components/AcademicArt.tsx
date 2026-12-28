import type { ReactNode } from 'react'

// Decorative compass constructions. These never encode a student's results.
export function Compass({kind = 'orbit'}: {kind?: 'orbit' | 'solid' | 'arc'}) {
  return <svg className="compass" viewBox="0 0 240 180" fill="none" aria-hidden="true">
    <g stroke="currentColor" strokeWidth="1.1">
      <circle cx="120" cy="90" r="78" strokeDasharray="1 5" />
      <circle cx="120" cy="90" r="63" opacity=".55"/>
      <path d="M12 90H228M120 4V176" strokeDasharray="4 5" opacity=".62"/>
      {kind === 'orbit' ? <g transform="rotate(-26 120 90)">
        <ellipse cx="120" cy="90" rx="115" ry="32"/>
        <ellipse cx="120" cy="90" rx="34" ry="63"/>
        <path d="M57 90h126m-63-63v126"/>
        <circle cx="120" cy="90" r="22" fill="#e8b567" stroke="none" />
        <circle cx="210" cy="70" r="6" fill="currentColor" />
      </g> : kind === 'solid' ? <>
        <path d="M120 27 65 58v64l55 31 55-31V58zM65 58l55 32 55-32m-55 32v63" />
        <path d="M65 122l55-95 55 95z" fill="#e6b658" fillOpacity=".24"/>
        <path d="M65 122l55-32 55 32" strokeDasharray="3 4"/>
      </> : <>
        <path d="M30 154Q112 -74 210 154M30 154 116 40 210 154Z" />
        <path d="M116 40v114M30 154h180" stroke="#e3ad57"/>
        <circle cx="116" cy="40" r="6" fill="#e3ad57" />
      </>}
    </g>
    <path d="M192 20q1 10 11 11-10 1-11 11-1-10-11-11 10-1 11-11M44 115q1 7 8 8-7 1-8 8-1-7-8-8 7-1 8-8" fill="#dba651" />
  </svg>
}

export function Chapter({label, title, children, art='orbit'}: {
  label:string
  title:ReactNode
  children?:ReactNode
  art?: 'orbit' | 'solid' | 'arc' | 'campus'
}) {
  return <header className={'chapter '+(art==='campus'?'campus':'')}>
    <div>
      <p className="rubric">{label}</p>
      <h1>{title}</h1>
      {children}
    </div>
    {art === 'campus' ? <img src="/observatory.svg" alt="" /> : <Compass kind={art} />}
  </header>
}
