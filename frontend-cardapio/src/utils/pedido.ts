import {
  AdicionalItem,
  DadosCheckout,
  ItemCarrinho,
  RESTAURANTE_CONFIG,
  TAXA_ENTREGA,
  TipoEntrega,
  WHATSAPP_ATUAL,
} from '../data/cardapio';

const formatadorBRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

export function formatarMoeda(valor: number): string {
  return formatadorBRL.format(valor);
}

/** Máscara simples para telefone brasileiro (10 ou 11 dígitos) */
export function formatarTelefone(valor: string): string {
  const digitos = valor.replace(/\D/g, '').slice(0, 11);
  if (digitos.length <= 2) return digitos;
  if (digitos.length <= 6) {
    return `(${digitos.slice(0, 2)}) ${digitos.slice(2)}`;
  }
  if (digitos.length <= 10) {
    return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
  }
  return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`;
}

/** Gera chave única combinando item, adicionais ordenados e observação */
export function gerarChaveCarrinho(
  itemId: string,
  adicionais: AdicionalItem[],
  observacao: string
): string {
  const addKey = adicionais
    .map((a) => a.id)
    .sort()
    .join(',');
  const obsKey = observacao.trim().toLowerCase();
  return `${itemId}|${addKey}|${obsKey}`;
}

export function calcularPrecoUnitario(
  precoBase: number,
  adicionais: AdicionalItem[]
): number {
  const somaAdicionais = adicionais.reduce((acc, add) => acc + add.preco, 0);
  return precoBase + somaAdicionais;
}

export function calcularSubtotalItem(itemCarrinho: ItemCarrinho): number {
  return (
    calcularPrecoUnitario(itemCarrinho.item.preco, itemCarrinho.adicionais) *
    itemCarrinho.quantidade
  );
}

export interface ResumoPedido {
  quantidadeTotal: number;
  subtotal: number;
  taxaEntrega: number;
  total: number;
}

export function calcularResumoCarrinho(
  itens: ItemCarrinho[],
  tipoEntrega: TipoEntrega
): ResumoPedido {
  const quantidadeTotal = itens.reduce((acc, i) => acc + i.quantidade, 0);
  const subtotal = itens.reduce((acc, i) => acc + calcularSubtotalItem(i), 0);
  const taxaEntrega =
    itens.length > 0 && tipoEntrega === 'entrega' ? TAXA_ENTREGA : 0;
  return {
    quantidadeTotal,
    subtotal,
    taxaEntrega,
    total: subtotal + taxaEntrega,
  };
}

const ROTULO_PAGAMENTO: Record<DadosCheckout['pagamento'], string> = {
  pix: 'Pix (a combinar na confirmação)',
  dinheiro: 'Dinheiro',
  cartao: 'Cartão na entrega/retirada',
};

/** Monta o texto estruturado do pedido pronto para WhatsApp */
export function montarMensagemWhatsApp(
  itens: ItemCarrinho[],
  checkout: DadosCheckout,
  resumo: ResumoPedido
): string {
  const linhas: string[] = [];

  linhas.push(`*PEDIDO — ${RESTAURANTE_CONFIG.nome}*`);
  if (RESTAURANTE_CONFIG.demonstrativo) {
    linhas.push('_(Demonstração de cardápio digital — valores de exemplo)_');
  }
  linhas.push('');
  linhas.push('*ITENS DO PEDIDO:*');

  itens.forEach((entry, index) => {
    const subtotalItem = calcularSubtotalItem(entry);
    linhas.push(
      `${index + 1}. *${entry.quantidade}x ${entry.item.nome}* — ${formatarMoeda(subtotalItem)}`
    );
    if (entry.adicionais.length > 0) {
      entry.adicionais.forEach((add) => {
        const valorTexto = add.preco > 0 ? ` (+${formatarMoeda(add.preco)})` : ' (sem custo)';
        linhas.push(`   • Adicional: ${add.nome}${valorTexto}`);
      });
    }
    if (entry.observacao.trim()) {
      linhas.push(`   • Obs.: ${entry.observacao.trim()}`);
    }
  });

  linhas.push('');
  linhas.push('*MODALIDADE:*');
  if (checkout.tipoEntrega === 'entrega') {
    linhas.push('Entrega');
    linhas.push(
      `Endereço: ${checkout.rua.trim()}, nº ${checkout.numero.trim()} — ${checkout.bairro.trim()}`
    );
    if (checkout.complemento.trim()) {
      linhas.push(`Complemento/Ref.: ${checkout.complemento.trim()}`);
    }
  } else {
    linhas.push('Retirada no balcão');
  }

  linhas.push('');
  linhas.push('*DADOS DO CLIENTE:*');
  linhas.push(`Nome: ${checkout.nome.trim()}`);
  linhas.push(`Telefone: ${checkout.telefone.trim()}`);

  linhas.push('');
  linhas.push('*PAGAMENTO:*');
  linhas.push(ROTULO_PAGAMENTO[checkout.pagamento]);
  if (checkout.pagamento === 'dinheiro') {
    linhas.push(
      checkout.trocoPara.trim()
        ? `Troco para: ${checkout.trocoPara.trim()}`
        : 'Sem necessidade de troco'
    );
  }

  linhas.push('');
  linhas.push(`Subtotal: ${formatarMoeda(resumo.subtotal)}`);
  if (checkout.tipoEntrega === 'entrega' && !RESTAURANTE_CONFIG.demonstrativo) {
    linhas.push('Taxa de entrega: a combinar com a casa');
    linhas.push(`*TOTAL (sem a taxa de entrega): ${formatarMoeda(resumo.total)}*`);
  } else {
    linhas.push(
      checkout.tipoEntrega === 'entrega'
        ? `Taxa de entrega: ${formatarMoeda(resumo.taxaEntrega)}`
        : 'Taxa de entrega: R$ 0,00 (retirada)'
    );
    linhas.push(`*TOTAL: ${formatarMoeda(resumo.total)}*`);
  }

  return linhas.join('\n');
}

export function gerarUrlWhatsApp(mensagem: string): string {
  return `https://wa.me/${WHATSAPP_ATUAL}?text=${encodeURIComponent(mensagem)}`;
}
