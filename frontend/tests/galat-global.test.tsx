// Fitur: Penanganan galat global -- komponen yang rusak diganti layar galat, bukan layar putih.
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ErrorBoundary from '../src/components/ErrorBoundary'

let rusak = true
function Rapuh() {
  if (rusak) throw new Error('data.map is not a function')
  return <p>Halaman normal</p>
}

test('galat render menampilkan layar galat dan bisa dicoba lagi', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  render(<ErrorBoundary><Rapuh /></ErrorBoundary>)

  expect(screen.getByRole('alert')).toHaveTextContent('Halaman ini mengalami gangguan')
  expect(screen.getByText('data.map is not a function')).toBeInTheDocument()

  rusak = false
  await userEvent.click(screen.getByRole('button', { name: 'Coba lagi' }))
  expect(screen.getByText('Halaman normal')).toBeInTheDocument()
})
