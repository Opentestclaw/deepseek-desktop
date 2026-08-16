import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DesktopCapabilities } from '../src/renderer/desktop-capabilities.tsx'

describe('desktop capability disclosure snapshot', () => {
  it('renders the supported carrier and every unavailable prototype destination', () => {
    const html = renderToStaticMarkup(createElement(DesktopCapabilities, {
      close: () => {},
      t: ((key: string) => key) as never,
    }))
    expect(html).toMatchSnapshot()
  })
})
