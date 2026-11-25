# StudySchool + Supabase

## 1. Criar o projeto
1. Crie um projeto em https://supabase.com/.
2. Abra **Project Settings > API** (ou **Data API / API Keys**, conforme a interface).
3. Copie a **Project URL** e a chave pública **anon** ou **publishable**.

## 2. Criar a tabela e proteger os dados
1. No painel do Supabase, abra **SQL Editor**.
2. Cole o conteúdo de `supabase_setup.sql` e clique em **Run**.
3. A tabela `studyschool_data` terá RLS habilitado. As políticas limitam cada conta aos próprios dados.

## 3. Conectar o site
1. Abra `supabase-config.js`.
2. Substitua `COLE_AQUI_SUA_PROJECT_URL` e `COLE_AQUI_SUA_PUBLISHABLE_OU_ANON_KEY` pelos valores do seu projeto.
3. Salve e envie todos os arquivos para o GitHub Pages.

Use somente a chave pública (anon/publishable) no navegador. **Nunca** coloque `service_role` ou qualquer chave secreta no HTML/JavaScript.

## 4. Autenticação por e-mail
No Supabase, abra **Authentication > URL Configuration** e configure:
- Site URL: endereço publicado do StudySchool.
- Redirect URLs: endereço publicado e, se necessário, `http://localhost:5500/**` para testes locais.

Se a confirmação de e-mail estiver ativada, o estudante precisará confirmar o e-mail antes do primeiro login. Para um teste inicial, você pode ajustar isso em **Authentication > Providers > Email**, conforme as regras que deseja aplicar.

## O que foi conectado
- Cadastro e login reais pelo Supabase Auth.
- Cronograma, tarefas, metas e anotações salvos na nuvem.
- Os dados ficam associados ao ID da conta autenticada.
- Políticas RLS impedem que um estudante leia ou altere os dados de outro.

O cronômetro e a preferência de tema continuam sendo recursos locais do navegador; os registros de estudo, tarefas, metas e anotações são sincronizados.
