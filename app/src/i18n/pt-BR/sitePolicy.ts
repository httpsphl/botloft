// A política de privacidade do site (spec 39.7).

import type { SiteMessages } from "../en/site";

export const sitePolicy: SiteMessages["policy"] = {
  meta: {
    title: "Política de privacidade · Botloft",
    description:
      "O que o Botloft guarda, o que o servidor dele vê e não vê, e o que ele faz com o login do Google.",
  },
  title: "Política de privacidade",
  updated: "Atualizada em 18 de dezembro de 2026",
  lead: "O Botloft roda no seu computador. Esta página diz o que sai dele, o que o nosso servidor guarda, o que o servidor não consegue ver e como apagar tudo.",
  sections: {
    who: {
      title: "Quem somos",
      body: [
        "O Botloft é um projeto independente de Phelipe Lorran, com o código aberto no [GitHub](https://github.com/httpsphl/botloft). “Nós”, nesta página, quer dizer o projeto e o servidor da conta que ele mantém em botloft.comitium.com.br. O Botloft não tem ligação com a Anthropic, o Google ou a OpenAI.",
      ],
    },
    computer: {
      title: "No seu computador",
      body: [
        "Seus agentes, as conversas, os arquivos, a memória e as chaves deles ficam na pasta do Botloft no seu computador. O Botloft não tem telemetria, anúncios nem rastreamento.",
        "Além da sua conta, ele usa a rede para procurar atualizações (no GitHub) e para o trabalho dos seus agentes: o que eles mandam ao motor que você escolheu (Claude Code, Antigravity ou Codex), nos termos desse fornecedor, e os sites e ferramentas que eles usam.",
        "Um relato de problema ou uma mensagem ao suporte só sai do seu computador quando você clica em Enviar, e você pode ler o texto inteiro antes. Ele leva a versão do Botloft, o seu sistema, o seu idioma, o tema do app, a versão do Claude Code, o tipo de página que estava aberta (nunca o nome dela), a hora, o que quebrou (texto técnico), o que você escreveu e o e-mail da sua conta, para podermos responder. O Botloft não inclui conversa, arquivo nem chave; o texto técnico de um erro pode, raramente, repetir algo que estava na sua tela, e por isso você pode ler tudo antes de enviar.",
      ],
    },
    account: {
      title: "Sua conta",
      body: [
        "O Botloft pede que você entre, com o Google ou com um link mandado por e-mail, para que seus agentes voltem em qualquer computador que você usar. O servidor guarda:",
        "Ele nunca guarda senha: não existe senha.",
      ],
      list: [
        "seu e-mail, e o nome e a foto que você der à conta (com o Google, o nome e a foto do Google, para começar);",
        "com o Google, o número que diferencia uma conta do Google de outra, para a mesma pessoa sempre entrar na mesma conta;",
        "os computadores e celulares em que você entrou, com o nome deles e quando cada um foi usado pela última vez;",
        "cópias leves das suas equipes, agentes, configurações, rotinas, logos e memória, lacradas no seu computador, com o tamanho, a data e o computador que as mandou (conversas e arquivos não vão nelas);",
        "uma impressão digital curta da chave das suas cópias, nunca a chave, e, se você fez um código de recuperação, a chave lacrada com esse código;",
        "enquanto um computador novo pede a chave a um dos seus, o pedido e a resposta lacrada, por no máximo 10 minutos.",
      ],
    },
    sealed: {
      title: "O que o servidor não consegue ver",
      body: [
        "Cada cópia é lacrada no seu computador com a chave da sua conta antes de ser enviada. Essa chave fica nos seus computadores, numa pasta escondida do seu próprio Google Drive (se você entra com o Google) ou num código de recuperação que só você tem. O servidor nunca a recebe, então não consegue abrir suas cópias, e nem conseguiria quem tomasse o servidor.",
        "Quando um computador novo pede a chave, os dois computadores mostram o mesmo código de seis dígitos. Um pedido falso, ou alterado no caminho, mostraria um código que não bate.",
      ],
    },
    google: {
      title: "Entrar com o Google",
      body: [
        "Se você escolhe o Google, o Botloft pede ao Google seu nome, seu e-mail e sua foto, e permissão para guardar arquivos numa pasta escondida do seu Google Drive que só o Botloft usa (a pasta de dados do app). Ele não vê nenhum outro arquivo do seu Drive.",
        "O Botloft guarda lá a chave das suas cópias, para que um computador novo em que você entrar consiga abri-las. Seu nome e sua foto aparecem no Botloft e nos seus outros computadores; seu e-mail identifica sua conta.",
        "Se você pedir um backup completo, ele vai para uma pasta escondida como essa: seus agentes, as conversas, os arquivos e a memória deles, lacrados no seu computador com a chave das suas cópias antes de sair. Cada backup leva junto o nome do computador que o fez e a data. Na página do Google, você escolhe qual conta Google guarda os backups. Pode ser outra que não a da sua conta do Botloft, e uma conta feita com e-mail também pode usar; dessa conta Google o Botloft pede só o e-mail e essa pasta.",
        "Seu computador fala direto com o Google. Nosso servidor recebe só a prova assinada pelo Google de quem você é, e a confere. Ele nunca vê seu Drive, nem os backups completos, nem o acesso que o Google dá ao seu computador. Esse acesso fica só na memória do seu computador, por no máximo uma hora, e nunca é salvo.",
        "O uso e a transferência, pelo Botloft, de informações recebidas das APIs do Google para qualquer outro app seguem a [Política de Dados do Usuário dos Serviços de API do Google](https://developers.google.com/terms/api-services-user-data-policy), incluindo os requisitos de Uso Limitado. Não vendemos essas informações, não as usamos para anúncios e não deixamos ninguém lê-las.",
        "Você pode tirar o acesso do Botloft quando quiser na [sua Conta do Google](https://myaccount.google.com/connections). Cada backup completo pode ser apagado no Botloft, em Configurações, Histórico e cópias. Para apagar de uma vez a chave e todos os backups, escolha “Excluir dados ocultos do app” para o Botloft nas configurações do Google Drive, em “Gerenciar apps”.",
      ],
    },
    phone: {
      title: "Seu celular",
      body: [
        "Se você conecta um celular, o que ele e o seu computador dizem um ao outro passa pelo servidor lacrado de ponta a ponta: o servidor não consegue ler, só vê quando conversam e quanto. Os arquivos que o celular manda esperam no servidor, lacrados, até o computador pegá-los, por no máximo 2 horas. Os avisos chegam ao celular pelo serviço de push do navegador dele e não levam conteúdo.",
      ],
    },
    others: {
      title: "Quem mais participa",
      body: [
        "Cada um destes vê só o que precisa para a sua parte, nos termos de privacidade dele:",
        "Não compartilhamos mais nada com ninguém e nunca vendemos dados.",
      ],
      list: [
        "a Hostinger mantém a máquina em que o servidor roda;",
        "a Cloudflare leva o tráfego do site e guarda as cópias lacradas e os arquivos do celular;",
        "o Resend entrega os e-mails de entrada e de confirmação, e leva até a nossa caixa de e-mail os relatos de problema e as mensagens ao suporte que você nos manda;",
        "o Google, se você entra com o Google ou faz um backup completo no seu Drive, e porque a nossa caixa de e-mail, onde chegam os relatos de problema e as mensagens ao suporte, fica no Gmail;",
        "o GitHub hospeda o código, os downloads e as atualizações.",
      ],
    },
    keep: {
      title: "Por quanto tempo guardamos",
      body: [
        "Sua conta fica até você apagá-la. Ela guarda as 5 cópias mais novas: cada nova tira a mais antiga. No seu Drive ficam os 3 backups completos mais novos: cada novo tira o mais antigo. Eles são seus e ficam lá até você apagá-los, mesmo se apagar a conta. O proxy na frente do servidor guarda o IP de quem visita por 7 dias, para frear abuso.",
        "Apagar a conta, nas Configurações do Botloft, em Conta, manda uma confirmação ao seu e-mail. Confirmar apaga de uma vez a conta, os computadores e celulares dela e todas as cópias. Sair da conta num computador tira só o acesso daquele computador; os agentes dele continuam lá.",
        "Um relato de problema ou uma mensagem ao suporte não fica guardado no servidor: ele segue por e-mail para a caixa de entrada da equipe do Botloft, no Gmail, onde fica para podermos responder. O servidor guarda só a contagem de quantos foram enviados, sem o texto, por cerca de um dia.",
      ],
    },
    site: {
      title: "Este site",
      body: [
        "Este site não tem cookies, contador de visitas nem nada de outras empresas. Seu navegador só lembra o idioma que você escolheu.",
      ],
    },
    choices: {
      title: "Suas escolhas",
      body: [
        "No Botloft você muda seu nome e sua foto, vê os computadores e celulares da sua conta e tira qualquer um deles, e apaga a conta com tudo o que há nela. Você também pode nos pedir o que guardamos sobre você, uma cópia disso, ou que corrijamos ou apaguemos, onde quer que você more.",
      ],
    },
    changes: {
      title: "Mudanças",
      body: [
        "Quando esta página muda, a data no alto muda também. Uma mudança no que guardamos também é contada nas notas da versão.",
      ],
    },
    contact: {
      title: "Contato",
      body: [
        "Escreva para nós numa [issue no GitHub](https://github.com/httpsphl/botloft/issues) ou, para algo particular, num [relato privado](https://github.com/httpsphl/botloft/security/advisories/new). Você também pode escrever pelo app, em Configurações > Suporte.",
      ],
    },
  },
  back: "Voltar ao Botloft",
};
