import type { ComponentPropsWithoutRef } from 'react'

type WithNode<T extends keyof React.JSX.IntrinsicElements> = ComponentPropsWithoutRef<T> & {
  node?: unknown
}

export const markdownComponents = {
  a: ({ node: _node, className, ...props }: WithNode<'a'>) => (
    <a
      {...props}
      className={className ? `${className} break-words` : 'break-words'}
      target="_blank"
      rel="noopener noreferrer"
    />
  ),
  table: ({ node: _node, ...props }: WithNode<'table'>) => (
    <div className="overflow-x-auto max-w-full">
      <table {...props} />
    </div>
  ),
  h1: ({ node: _node, ...props }: WithNode<'h1'>) => <h3 {...props} />,
  h2: ({ node: _node, ...props }: WithNode<'h2'>) => <h4 {...props} />,
  h3: ({ node: _node, ...props }: WithNode<'h3'>) => <h5 {...props} />,
  h4: ({ node: _node, ...props }: WithNode<'h4'>) => <h6 {...props} />,
}
