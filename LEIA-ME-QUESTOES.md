# StudySchool — Central de Questões estilo ENEM

Esta versão adiciona a Central de Questões com questões autorais inspiradas no formato contextualizado do ENEM (não reproduções de provas oficiais), três níveis e XP persistido no campo `quiz` do JSON `content` já existente na tabela `studyschool_data`.

## Atualização
1. Faça backup do repositório atual.
2. No GitHub, substitua `index.html`, `style.css` e `script.js` pelos arquivos desta pasta.
3. Não substitua `supabase-config.js` pela versão incluída se já está funcionando; mantenha seu URL e chave publishable atuais.
4. Não execute SQL adicional: o XP usa a tabela e as permissões existentes.
5. Commit e aguarde o Pages publicar. Depois recarregue o site com Ctrl+F5.

## Pontuação
- Nível 1: 10 XP por acerto
- Nível 2: 20 XP por acerto
- Nível 3: 30 XP por acerto
- XP, acertos totais e estatísticas por matéria são guardados na conta do usuário.

O banco inicial contém 15 questões autorais, 3 por matéria (Matemática, Português, Ciências da Natureza, História e Geografia), distribuídas pelos níveis. Mais questões podem ser adicionadas ao `quizBank` em `script.js`.
