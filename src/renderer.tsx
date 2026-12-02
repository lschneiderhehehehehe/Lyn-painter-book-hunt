import { jsxRenderer } from 'hono/jsx-renderer'

export const renderer = jsxRenderer(({ children }) => {
  return (
    <html>
      <head>
        <link href="/static/style.css?v=5" rel="stylesheet" />
      </head>
      <body>{children}</body>
    </html>
  )
})
