import { useEffect, useRef } from 'react'
import { useWorkspace } from '../context/WorkspaceContext'
import { OrderForm } from '../components/orders/OrderForm'
import { PageHeader } from '../components/ui/Page'

export function NewOrderScreen() {
  const { androidDraft, consumeAndroidDraft, navigate, selectOrder } = useWorkspace()
  const draftRef = useRef(androidDraft)
  useEffect(() => { if (draftRef.current) consumeAndroidDraft() }, [consumeAndroidDraft])

  return (
    <div className="page new-order-page">
      <PageHeader eyebrow="Recepción" title="Registrar nueva orden" description="Captura los datos del cliente, equipo, acceso, servicio e importes. El folio se asigna automáticamente." />
      <OrderForm key={draftRef.current ? `${draftRef.current.marca}-${draftRef.current.modelo}-${draftRef.current.imei}` : 'new-order'} order={null} draft={draftRef.current} onCancel={null} onSaved={(order) => { selectOrder(order.folio); navigate('orders') }} />
    </div>
  )
}
