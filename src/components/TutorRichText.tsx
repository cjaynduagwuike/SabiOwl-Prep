import { Suspense, lazy } from 'react'

const MathText = lazy(() => import('./MathText').then((module) => ({ default: module.MathText })))

export function TutorRichText({ text }: { text: string }) {
  const normalized = text.replace(/\\\(/g, '$').replace(/\\\)/g, '$').replace(/\\\[/g, '$$').replace(/\\\]/g, '$$')
  return (
    <Suspense fallback={<div className="whitespace-pre-wrap">{text}</div>}>
      <div className="space-y-2">{normalized.split(/\n{2,}/).map((block, index) => {
        const lines = block.trim().split('\n')
        if (lines.every((line) => /^\s*[-*] /.test(line))) return <ul key={index} className="list-disc space-y-1 pl-5">{lines.map((line, lineIndex) => <li key={lineIndex}><MathText text={line.replace(/^\s*[-*] /, '')} /></li>)}</ul>
        if (lines.every((line) => /^\s*\d+\. /.test(line))) return <ol key={index} className="list-decimal space-y-1 pl-5">{lines.map((line, lineIndex) => <li key={lineIndex}><MathText text={line.replace(/^\s*\d+\. /, '')} /></li>)}</ol>
        if (/^#{1,3} /.test(block)) return <p key={index} className="font-semibold"><MathText text={block.replace(/^#{1,3} /, '')} /></p>
        return <p key={index} className="whitespace-pre-wrap"><MathText text={block} /></p>
      })}</div>
    </Suspense>
  )
}
