# ADR 0005: a chave das cópias fica fora do servidor

Status: aceito (2026-12-02). Muda 27.1 e 27.10 da spec; o desenho está na seção 47.

## Contexto

A conta na nuvem (27) era opcional, e as cópias saíam seladas com uma senha que só o dono sabia. Para ter os agentes de volta num PC novo, o dono entrava, baixava a cópia, digitava essa senha e reiniciava. O envio automático guardava a senha no cofre do Windows, e por isso não existia no Linux nem no macOS.

O dono quer que a conta seja obrigatória ao abrir o Botloft, que dê para entrar com Google, e que entrar baste para ter os agentes de volta, sem passo de cópia.

## Decisões do dono (2026-12-02)

1. **E-mail continua por link**, sem senha, como em 27.3.
2. **O que volta é a cópia leve** de hoje (equipes, agentes, configurações, rotinas, logos e memória). Uma cópia completa, com conversas e arquivos, fica para um plano pago depois.
3. **O servidor do Botloft nunca consegue abrir as cópias**, mesmo com a conta obrigatória.

## O problema

O login, por link no e-mail ou por Google, passa pelo servidor. Quem controla o servidor pode, portanto, se passar pelo dono. Se a chave das cópias fosse entregue a quem entra na conta, o servidor também a teria. Uma chave que só o login abre não existe.

## Decisão

A chave das cópias é aleatória, uma por conta, e fica onde o servidor não chega:

- **Quem entra com Google** tem a chave na pasta escondida do app no próprio Google Drive (`drive.appdata`). O daemon faz o login no Google sozinho, com loopback e PKCE, e manda ao servidor só o ID token. O token do Drive não sai do computador e nem é guardado.
- **Num PC novo sem Drive**, outro computador da conta (ou o celular) aprova, depois de o dono conferir um código de 6 dígitos nas duas telas. A chave vai selada para uma chave pública do PC novo, e o servidor só repassa.
- **O código de recuperação** é a última saída: 160 bits que só o dono tem, e o servidor guarda a chave selada com ele.

O servidor guarda só o id da chave, gravado uma vez, para dois computadores não selarem com chaves diferentes.

## Alternativas descartadas

- **Só o servidor guarda a chave.** É o mais simples, mas o servidor passaria a poder abrir as cópias de todos, que trazem a memória dos agentes e podem ter dado pessoal e de saúde (13).
- **Manter a senha da cópia.** Contraria o pedido: um passo a mais em todo PC novo.
- **Passkey com PRF.** O Windows Hello só ganhou PRF no começo de 2026, e a passkey dele fica presa ao aparelho, então não serve a um PC novo. As passkeys sincronizadas dependem do navegador, não do WebView2.

## Consequências

- O envio automático deixa de pedir senha e cofre, e passa a funcionar no Linux e no macOS.
- O formato do lacre ganha uma versão 2, com a chave direto. A versão 1, com senha, continua para o arquivo salvo à mão e para as cópias antigas.
- Quem perde todos os computadores, o celular, o Drive e o código de recuperação perde as cópias. O app mostra o código ao criar a conta pelo e-mail, e lembra dele no Início até o dono o guardar.
- O relay passa a ficar aberto em todo computador com conta, para ouvir os pedidos de chave.
