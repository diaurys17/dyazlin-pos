/**
 * Catálogo centralizado y tipado de los textos de ayuda existentes en cada pantalla.
 * (Solo textos migrados que ya existían inline en la UI; textos nuevos van en fases posteriores).
 */
export const HELP_TEXTS = {
  shell: {
    cloudSync: {
      title: 'Conexión con la Nube',
      text: 'Nube al día confirma que inventario, pedidos y ventas están sincronizados con el celular. Si se va el internet, sigues vendiendo normal y luego sube solo.',
    },
  },
  login: {
    pinHelper: 'Elige tu perfil arriba, digita tu PIN de 4 a 6 números y presiona Enter.',
  },
  pos: {
    searchPlaceholder: 'Escanea etiqueta o busca ej. Blusa M Negro (F2)...',
    searchHelper: 'Escanea la etiqueta con el lector o escribe nombre, talla o color y presiona Enter (Atajo: F2).',
    holdTicket: {
      title: 'Venta en Espera (F8)',
      text: 'Pausa esta venta (F8) sin perder las prendas si la clienta quiere seguir viendo ropa mientras cobras a otra persona. Retómala luego en "En Espera".',
    },
    priceTier: {
      title: 'Tarifa Detalle / Mayor',
      text: 'Detalle es el precio normal. Mayor se aplica automáticamente al llevar el mínimo de piezas o cuando lo eliges aquí.',
    },
    discount: {
      title: 'Descuento en Caja',
      textForCap: (maxPct: number) =>
        `Rebaja directa en pesos (RD$) o porcentaje (%). Si pasa de ${maxPct}%, pedirá el PIN del Admin.`,
    },
    paymentMethods: {
      title: 'Mixto y Vales',
      text: 'Usa Mixto cuando la clienta paga combinando efectivo, tarjeta o transferencia. Usa Vale solo para canjear saldo a favor de una devolución (no es cupón de descuento).',
    },
    valePayment: {
      title: 'Pago con Vale (Saldo a Favor)',
      text: 'Canjea un saldo a favor emitido por una devolución o cambio anterior en Cambios / Vales. No es un cupón ni código de descuento.',
    },
    cashHelper: 'Si paga exacto, puedes dejar el campo vacío y pulsar Cobrar.',
    valeHelper:
      'Saldo a favor por devolución (no cupón de descuento). Escribe el código generado en Cambios / Vales y toca Validar.',
  },
  tiktok: {
    whatsappHelper: '10 dígitos sin guiones para enviarle factura.',
    cityPlaceholder: 'Ciudad / Provincia (ej. Santo Domingo)',
    addressPlaceholder: 'Dirección exacta o Sucursal paquetería',
    invoiceOrder: {
      title: 'Facturar Pedido',
      text: 'Confirma el cobro final del pedido, genera el ticket y descuenta definitivamente las prendas del inventario.',
    },
    releaseOrder: {
      title: 'Liberar Apartado',
      text: 'Cancela el apartado de este pedido y devuelve las prendas reservadas al stock disponible para vender en tienda.',
    },
    paymentStatus: {
      title: 'Estado del Pago',
      text: 'Pendiente: solo separa la prenda. Abonado: registra un adelanto parcial. Pagado: la clienta ya pagó el total.',
    },
  },
  inventory: {
    matrixButton: {
      title: 'Matriz Tallas × Colores',
      text: 'Crea todas las combinaciones de tallas y colores de un mismo modelo en un solo cuadro e imprime sus stickers juntos.',
    },
    batchButton: {
      title: 'Ingreso por Lote o Paca',
      text: 'Ideal cuando llega mercancía nueva en cantidad: genera códigos únicos (para paca) o stock múltiple en segundos.',
    },
    tiktokReservedCol: {
      title: 'Apartado en TikTok',
      text: 'Unidades reservadas por pedidos de TikTok Live que aún están pendientes de facturar o entregar.',
    },
    availableCol: {
      title: 'Stock Disponible',
      text: 'Cantidad libre para vender ahora mismo en tienda física o en nuevos apartados (Total menos Apartado).',
    },
    wholesalePrice: {
      title: 'Precio Por Mayor',
      text: 'Se aplica automáticamente cuando el cliente lleva el mínimo de piezas o cuando seleccionas Mayor en caja.',
    },
    uniquePiece: {
      title: 'Pieza Única',
      text: 'Márcala cuando solo existe una unidad irrepetible (ropa de paca o modelo exclusivo).',
    },
    barcodeHelper: 'Déjalo vacío para generar uno automático.',
    prefixHelper: 'Letras iniciales para los códigos de barra automáticos (ej. ZAP00015).',
  },
  returns: {
    ticketHelper: 'Encuéntralo en la parte superior del recibo o en la pestaña Cuadre → Tickets Recientes.',
    modeSelector: {
      title: 'Generar Vale vs Devolver al Inventario',
      text: 'En ambas opciones la prenda regresa al inventario. "Generar Vale" además crea un saldo a favor en RD$ para canjear luego en Caja; "Cambio directo" solo devuelve la prenda al stock sin crear saldo (ideal si entregas otra talla o color al instante).',
    },
    voucherCard: {
      title: 'Cómo canjear el vale',
      text: 'En la pantalla de Caja selecciona método de pago Vale, escribe este código y presiona Validar.',
    },
  },
  cashRegister: {
    openingFloat: {
      title: 'Fondo Inicial',
      text: 'Dinero sencillo que dejas en el cajón al comenzar el turno para poder dar devuelta.',
    },
    openingHelper: 'Escribe 0 si la gaveta inicia sin sencillo.',
    cardVouchers: {
      title: 'Vouchers de Tarjeta',
      text: 'Suma los totales de todos los recibos (vouchers) del verifone/tarjeta cobrados durante este turno antes de cerrar caja.',
    },
    transfers: {
      title: 'Transferencias',
      text: 'Suma solo las transferencias bancarias confirmadas que corresponden a este turno.',
    },
    variance: {
      title: 'Cálculo del Cuadre',
      text: 'Compara lo que contaste contra lo esperado (fondo inicial + ventas del turno). Negativo indica faltante, positivo sobrante y RD$ 0.00 cuadre exacto.',
    },
    recentTickets: {
      title: 'Reimprimir o Anular',
      text: 'El ícono dorado abre la factura para WhatsApp/PDF. El botón rojo anula el ticket y devuelve todas las prendas al inventario.',
    },
    notesHelper: 'Anota cualquier salida de dinero, gasto menor o motivo si sobra o falta efectivo.',
  },
  clients: {
    usualSize: {
      title: 'Talla Habitual',
      text: 'Se calcula automáticamente según las tallas que más ha comprado esta clienta.',
    },
    whatsappHelper: 'Escribe 10 dígitos sin guiones para abrir su chat de WhatsApp en 1 clic.',
  },
  reportsSettings: {
    netProfit: {
      title: 'Ganancia Estimada',
      text: 'Suma de tus ventas menos el costo de compra registrado en cada prenda durante estas fechas.',
    },
    dgiiSection: {
      title: 'Recibo Interno vs Comprobantes DGII',
      text: 'Actualmente emites recibos internos sin ITBIS (0%). Cuando formalices NCF o factura electrónica DGII, se activará aquí sin perder tu historial.',
    },
    receiptPrinter: {
      title: 'Cómo elegir la conexión',
      text: 'Deja Cable USB directo si está conectada por USB a esta PC (abre el cajón del dinero). Usa Red/Wi-Fi solo si conectaron el cable de red con IP fija.',
    },
    receiptPrinterHelper: 'Elige la impresora de caja (ej. Q-MAX) para imprimir tickets al cobrar.',
    labelPrinterHelper: 'Para imprimir etiquetas adhesivas de precio y código de barras (1.25" × 1.00").',
    cashierDiscountCap: {
      title: 'Tope de Descuento',
      text: 'Porcentaje máximo que puede rebajar una cajera en caja. Si aplica un descuento mayor, pedirá PIN de Administrador.',
    },
    cashierDiscountHelper:
      'Si una cajera aplica un descuento mayor a este porcentaje, el sistema pedirá clave del Admin.',
    footerHelper: 'Escribe normalmente y presiona la tecla Enter cuando quieras pasar a otra línea.',
  },
  users: {
    protectedRoot: {
      title: 'Cuenta Principal Protegida',
      text: 'Puedes modificar su nombre, usuario y PIN, pero nunca se puede eliminar ni desactivar para no perder el acceso de dueño.',
    },
    customPermissions: {
      title: 'Permisos Personalizados',
      text: 'Al elegir un rol se marcan sus permisos recomendados, pero puedes activar o quitar opciones puntuales según la confianza de cada empleado.',
    },
  },
  digitalInvoice: {
    sendActions: {
      title: 'Enviar Comprobante Digital',
      text: 'Copiar Texto WhatsApp deja el resumen listo para pegarlo en el chat de la clienta. Guardar PDF genera el comprobante elegante completo.',
    },
  },
} as const;
