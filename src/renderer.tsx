import { jsxRenderer } from 'hono/jsx-renderer'

export const renderer = jsxRenderer(({ children }) => {
  return (
    <html>
      <head>
        <link href="/static/style.css?v=8" rel="stylesheet" />
      </head>
      <body>{children}</body>
    </html>
  )
})
