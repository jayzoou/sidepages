import { useState, type ComponentType } from 'react'
import { BrowserRouter, MemoryRouter, useLocation } from 'react-router-dom'

export default function wrap({ Page, path }: { Page: ComponentType; path: string }) {
  function Reader() {
    const [count, setCount] = useState(0)
    const location = useLocation()
    return (
      <article data-path={location.pathname}>
        <Page />
        <button onClick={() => setCount(count + 1)}>Count {count}</button>
      </article>
    )
  }
  return function Site() {
    return import.meta.env.SSR ? (
      <MemoryRouter initialEntries={[path]}>
        <Reader />
      </MemoryRouter>
    ) : (
      <BrowserRouter>
        <Reader />
      </BrowserRouter>
    )
  }
}
