const API = window.location.origin;

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });

  if (!response.ok) {
    let detail = `Falha na API (${response.status}).`;
    try {
      const body = await response.json();
      if (body.error) detail = body.error;
    } catch {
      // Mantém a mensagem HTTP quando a resposta não contém JSON.
    }
    throw new Error(detail);
  }

  return response.status === 204 ? null : response.json();
}

function showMessage(element, message, isError = false) {
  element.textContent = message;
  element.classList.toggle("is-error", isError);
}

function createBookCard(book) {
  const card = document.createElement("li");
  card.className = "livro-card";

  const cover = document.createElement("div");
  cover.className = "livro-card__capa";
  if (book.imagem) {
    const image = document.createElement("img");
    image.src = book.imagem;
    image.alt = `Capa de ${book.titulo}`;
    cover.append(image);
  } else {
    cover.textContent = book.titulo;
  }

  const title = document.createElement("p");
  title.className = "livro-card__titulo";
  title.textContent = book.titulo;

  const author = document.createElement("p");
  author.className = "livro-card__autor";
  author.textContent = book.autor;

  const edit = document.createElement("a");
  edit.className = "livro-card__editar";
  edit.href = `livro-form.html?id=${encodeURIComponent(book.id)}`;
  edit.setAttribute("aria-label", `Editar ${book.titulo}`);
  edit.textContent = "Editar";

  card.append(cover, title, author, edit);
  return card;
}

async function initHome() {
  const list = document.querySelector(".livros");
  if (!list) return;

  const form = document.querySelector(".busca");
  const search = form.querySelector('input[name="q"]');
  const feedback = document.createElement("p");
  feedback.className = "admin-feedback";
  feedback.setAttribute("role", "status");
  feedback.setAttribute("aria-live", "polite");
  list.before(feedback);
  showMessage(feedback, "Carregando livros...");

  let books = [];
  const renderFilteredBooks = () => {
    const term = search.value.trim().toLocaleLowerCase("pt-BR");
    const filtered = books.filter((book) =>
      `${book.titulo} ${book.autor}`.toLocaleLowerCase("pt-BR").includes(term),
    );
    list.replaceChildren(...filtered.map(createBookCard));
    showMessage(feedback, `${filtered.length} livro(s) encontrado(s).`);
  };
  search.addEventListener("input", renderFilteredBooks);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    renderFilteredBooks();
  });

  try {
    books = await apiRequest("/livros");
    renderFilteredBooks();
    showMessage(feedback, `${books.length} livro(s) cadastrado(s).`);
  } catch (error) {
    list.replaceChildren();
    showMessage(feedback, `Não foi possível carregar os livros: ${error.message}`, true);
  }
}

function addCheckboxOptions(container, items, selectedIds = []) {
  container.replaceChildren();
  if (items.length === 0) {
    const empty = document.createElement("span");
    empty.textContent = "Nenhuma opção cadastrada.";
    container.append(empty);
    return;
  }

  for (const item of items) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = item.id;
    input.checked = selectedIds.includes(item.id);
    label.append(input, document.createTextNode(item.nome));
    container.append(label);
  }
}

function selectedIds(container) {
  return [...container.querySelectorAll('input[type="checkbox"]:checked')]
    .map((input) => Number(input.value));
}

function readCoverFile(file) {
  return new Promise((resolve, reject) => {
    if (file.size > 60 * 1024) {
      reject(new Error("A imagem deve ter no máximo 60 KB. Para capas maiores, informe uma URL."));
      return;
    }

    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(reader.result));
    reader.addEventListener("error", () => reject(new Error("Não foi possível ler a imagem selecionada.")));
    reader.readAsDataURL(file);
  });
}

function setPublicationDate(value) {
  if (!value) return;
  const formattedValue = String(value);
  const date = /^(\d{4})-(\d{2})-(\d{2})/.exec(formattedValue);
  const parts = date ? [date[3], date[2], date[1]] : formattedValue.split(/[/-]/);
  const [day, month, year] = parts;
  const inputs = document.querySelectorAll(".campo__data input");
  if (day && month && year && inputs.length === 3) {
    [day, month, year].forEach((part, index) => {
      inputs[index].value = part;
    });
  }
}

function getPublicationDate() {
  const inputs = [...document.querySelectorAll(".campo__data input")];
  const [day, month, year] = inputs.map((input) => input.value.trim());
  return day && month && year ? `${year}-${month}-${day}` : null;
}

async function initBookForm() {
  const form = document.getElementById("livro-form");
  if (!form) return;

  const feedback = document.createElement("p");
  feedback.className = "admin-feedback";
  feedback.setAttribute("role", "status");
  feedback.setAttribute("aria-live", "polite");
  form.querySelector(".acoes").before(feedback);

  const genreInput = document.getElementById("genero");
  const genreField = genreInput.closest(".campo");
  genreField.querySelector("label").textContent = "Gêneros:";
  const genres = document.createElement("div");
  genres.className = "admin-opcoes";
  genreInput.replaceWith(genres);

  const collectionField = document.createElement("div");
  collectionField.className = "campo";
  const collectionLabel = document.createElement("span");
  collectionLabel.className = "campo__rotulo";
  collectionLabel.textContent = "Coleções:";
  const collections = document.createElement("div");
  collections.className = "admin-opcoes";
  collectionField.append(collectionLabel, collections);
  genreField.after(collectionField);

  const coverInput = document.getElementById("capa");
  const coverLabel = coverInput.closest(".upload");
  const coverUrl = document.createElement("input");
  coverUrl.className = "admin-cover-url";
  coverUrl.type = "url";
  coverUrl.placeholder = "URL da capa (opcional se enviar arquivo)";
  coverUrl.setAttribute("aria-label", "URL da capa do livro");
  coverLabel.after(coverUrl);
  const coverHelp = document.createElement("small");
  coverHelp.className = "admin-cover-help";
  coverHelp.textContent = "Arquivos enviados devem ter até 60 KB; para capas maiores, use uma URL.";
  coverUrl.after(coverHelp);

  const preview = document.createElement("img");
  preview.className = "upload__preview";
  preview.alt = "Pré-visualização da capa";
  preview.hidden = true;
  coverLabel.prepend(preview);

  const removeCoverButton = document.getElementById("btn-remover-capa");
  removeCoverButton.disabled = true;
  let coverRemoved = false;

  const deleteBookButton = document.getElementById("btn-deletar-livro");
  deleteBookButton.disabled = true;
  deleteBookButton.title = "Selecione um livro existente para excluir.";
  deleteBookButton.textContent = "Excluir livro";

  coverInput.addEventListener("change", () => {
    const file = coverInput.files[0];
    if (file) {
      coverRemoved = false;
      removeCoverButton.disabled = false;
      preview.src = URL.createObjectURL(file);
      preview.hidden = false;
    }
  });

  coverUrl.addEventListener("input", () => {
    if (coverUrl.value.trim()) {
      coverRemoved = false;
      removeCoverButton.disabled = false;
    }
  });

  removeCoverButton.addEventListener("click", () => {
    coverRemoved = true;
    coverInput.value = "";
    coverUrl.value = "";
    preview.removeAttribute("src");
    preview.hidden = true;
    removeCoverButton.disabled = true;
    showMessage(feedback, "A foto será removida ao salvar.");
  });

  let genresData;
  let collectionsData;
  let book = null;
  const id = new URLSearchParams(window.location.search).get("id");

  try {
    [genresData, collectionsData] = await Promise.all([
      apiRequest("/genero"),
      apiRequest("/colecoes"),
    ]);

    if (id) book = await apiRequest(`/livros/${encodeURIComponent(id)}`);

    addCheckboxOptions(genres, genresData, book?.generos ?? []);
    addCheckboxOptions(collections, collectionsData, book?.colecoes ?? []);

    if (book) {
      document.getElementById("titulo").value = book.titulo ?? "";
      document.getElementById("autor").value = book.autor ?? "";
      document.getElementById("descricao").value = book.descricao ?? "";
      document.getElementById("paginas").value = book.paginas ?? "";
      document.getElementById("sinopse").value = book.sinopse ?? "";
      const statusInput = [...form.querySelectorAll('input[name="status"]')]
        .find((input) => input.value === book.status);
      if (statusInput) statusInput.checked = true;
      coverUrl.value = book.imagem?.startsWith("data:") ? "" : book.imagem ?? "";
      if (book.imagem) {
        preview.src = book.imagem;
        preview.hidden = false;
        removeCoverButton.disabled = false;
      }
      setPublicationDate(book.datadepublicacao);
    } else {
      document.getElementById("btn-add-colecao").remove();
      document.getElementById("btn-remover-colecao").remove();
    }
  } catch (error) {
    showMessage(feedback, `Não foi possível carregar os dados: ${error.message}`, true);
    form.querySelector('button[type="submit"]').disabled = true;
    return;
  }

  if (book) {
    deleteBookButton.disabled = false;
    deleteBookButton.title = "Excluir este livro permanentemente.";
    deleteBookButton.addEventListener("click", async () => {
      const confirmed = window.confirm(
        `Tem certeza que deseja excluir "${book.titulo}"? Essa ação não poderá ser desfeita.`,
      );
      if (!confirmed) return;

      deleteBookButton.disabled = true;
      showMessage(feedback, "Excluindo livro...");
      try {
        await apiRequest(`/livros/${encodeURIComponent(id)}`, {
          method: "DELETE",
        });
        window.location.href = "home.html";
      } catch (error) {
        deleteBookButton.disabled = false;
        showMessage(feedback, `Não foi possível excluir o livro: ${error.message}`, true);
      }
    });

    const addCollectionButton = document.getElementById("btn-add-colecao");
    const removeCollectionButton = document.getElementById("btn-remover-colecao");
    addCollectionButton.addEventListener("click", async () => {
      const ids = selectedIds(collections);
      if (!ids.length) {
        showMessage(feedback, "Selecione ao menos uma coleção.");
        return;
      }

      try {
        await apiRequest(`/livros/${encodeURIComponent(id)}/colecao`, {
          method: "POST",
          body: JSON.stringify({ colecao_id: ids }),
        });
        showMessage(feedback, "Livro adicionado às coleções selecionadas.");
      } catch (error) {
        showMessage(feedback, `Não foi possível adicionar às coleções: ${error.message}`, true);
      }
    });

    removeCollectionButton.addEventListener("click", async () => {
      const ids = selectedIds(collections);
      if (!ids.length) {
        showMessage(feedback, "Selecione ao menos uma coleção para remover.");
        return;
      }

      try {
        await apiRequest(`/livros/${encodeURIComponent(id)}/colecao`, {
          method: "DELETE",
          body: JSON.stringify({ colecao_id: ids }),
        });
        collections.querySelectorAll('input[type="checkbox"]:checked')
          .forEach((input) => { input.checked = false; });
        showMessage(feedback, "Livro removido das coleções selecionadas.");
      } catch (error) {
        showMessage(feedback, `Não foi possível remover das coleções: ${error.message}`, true);
      }
    });
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    showMessage(feedback, "Salvando...");

    try {
      const file = coverInput.files[0];
      let image;
      if (coverRemoved) {
        image = "";
      } else {
        image = file ? await readCoverFile(file) : coverUrl.value.trim() || book?.imagem || "";
      }

      if (!book && !image) {
        throw new Error("Informe a URL ou selecione uma imagem para a capa.");
      }

      const payload = {
        titulo: document.getElementById("titulo").value.trim(),
        autor: document.getElementById("autor").value.trim(),
        descricao: document.getElementById("descricao").value.trim(),
        status: form.querySelector('input[name="status"]:checked').value,
        paginas: document.getElementById("paginas").value,
        imagem: image,
        datadepublicacao: getPublicationDate(),
        sinopse: document.getElementById("sinopse").value.trim(),
        generos_id: selectedIds(genres),
        colecao_id: selectedIds(collections),
      };

      const savedBook = book
        ? await apiRequest(`/livros/${encodeURIComponent(id)}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        })
        : await apiRequest("/livros/create", {
          method: "POST",
          body: JSON.stringify(payload),
        });

      if (book) {
        const newGenres = selectedIds(genres);
        const newCollections = selectedIds(collections);
        if (newGenres.length) {
          await apiRequest(`/livros/${encodeURIComponent(id)}/generos`, {
            method: "POST",
            body: JSON.stringify({ generos_id: newGenres }),
          });
        }
        if (newCollections.length) {
          await apiRequest(`/livros/${encodeURIComponent(id)}/colecao`, {
            method: "POST",
            body: JSON.stringify({ colecao_id: newCollections }),
          });
        }
      }

      showMessage(feedback, book ? "Livro atualizado com sucesso." : `Livro criado com sucesso (ID ${savedBook.id}).`);
      if (!book) {
        window.setTimeout(() => {
          window.location.href = "home.html";
        }, 900);
      }
    } catch (error) {
      showMessage(feedback, `Não foi possível salvar: ${error.message}`, true);
    } finally {
      submit.disabled = false;
    }
  });
}

function initCategories() {
  const collectionForm = document.getElementById("form-colecao");
  if (!collectionForm) return;

  const genreForm = document.getElementById("form-genero");

  const setupCategory = ({ form, list, feedback, endpoint, singular }) => {
    let items = [];

    const render = () => {
      list.replaceChildren();
      if (items.length === 0) {
        showMessage(feedback, `Nenhum(a) ${singular} cadastrada.`);
        return;
      }

      for (const item of items) {
        const row = document.createElement("li");
        row.className = "categoria__item";

        const name = document.createElement("span");
        name.className = "categoria__nome";
        name.textContent = item.nome;

        const actions = document.createElement("div");
        actions.className = "categoria__acoes";

        const editButton = document.createElement("button");
        editButton.type = "button";
        editButton.className = "btn";
        editButton.textContent = "Editar";
        editButton.addEventListener("click", () => {
          row.replaceChildren();
          row.className = "categoria__item categoria__item-editando";

          const input = document.createElement("input");
          input.type = "text";
          input.value = item.nome;
          input.maxLength = 100;
          input.setAttribute("aria-label", `Novo nome do(a) ${singular}`);

          const editActions = document.createElement("div");
          editActions.className = "categoria__acoes";

          const saveButton = document.createElement("button");
          saveButton.type = "button";
          saveButton.className = "btn";
          saveButton.textContent = "Salvar";
          saveButton.addEventListener("click", async () => {
            const nome = input.value.trim();
            if (!nome) {
              showMessage(feedback, `Informe o nome do(a) ${singular}.`, true);
              input.focus();
              return;
            }

            saveButton.disabled = true;
            try {
              await apiRequest(`${endpoint}/${encodeURIComponent(item.id)}`, {
                method: "PUT",
                body: JSON.stringify({ nome }),
              });
              item.nome = nome;
              row.className = "categoria__item";
              render();
              showMessage(feedback, `${singular[0].toUpperCase()}${singular.slice(1)} atualizado(a) com sucesso.`);
            } catch (error) {
              saveButton.disabled = false;
              showMessage(feedback, `Não foi possível atualizar: ${error.message}`, true);
            }
          });

          const cancelButton = document.createElement("button");
          cancelButton.type = "button";
          cancelButton.className = "btn";
          cancelButton.textContent = "Cancelar";
          cancelButton.addEventListener("click", render);

          editActions.append(saveButton, cancelButton);
          row.append(input, editActions);
          input.focus();
          input.select();
        });

        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "btn";
        deleteButton.textContent = "Excluir";
        deleteButton.addEventListener("click", async () => {
          if (!window.confirm(`Deseja excluir "${item.nome}"?`)) return;
          deleteButton.disabled = true;
          try {
            await apiRequest(`${endpoint}/${encodeURIComponent(item.id)}`, {
              method: "DELETE",
            });
            items = items.filter(({ id }) => id !== item.id);
            render();
            showMessage(feedback, `${singular[0].toUpperCase()}${singular.slice(1)} excluído(a) com sucesso.`);
          } catch (error) {
            deleteButton.disabled = false;
            showMessage(feedback, `Não foi possível excluir: ${error.message}`, true);
          }
        });

        actions.append(editButton, deleteButton);
        row.append(name, actions);
        list.append(row);
      }

      showMessage(feedback, `${items.length} cadastro(s) encontrado(s).`);
    };

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const input = form.elements.nome;
      const nome = input.value.trim();
      if (!nome) {
        showMessage(feedback, `Informe o nome do(a) ${singular}.`, true);
        input.focus();
        return;
      }

      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      showMessage(feedback, "Salvando...");
      try {
        const created = await apiRequest(endpoint, {
          method: "POST",
          body: JSON.stringify({ nome }),
        });
        items.push(created);
        items.sort((a, b) => a.id - b.id);
        input.value = "";
        render();
        showMessage(feedback, `${singular[0].toUpperCase()}${singular.slice(1)} cadastrado(a) com sucesso.`);
      } catch (error) {
        showMessage(feedback, `Não foi possível cadastrar: ${error.message}`, true);
      } finally {
        submit.disabled = false;
      }
    });

    showMessage(feedback, "Carregando...");
    apiRequest(endpoint)
      .then((data) => {
        items = data;
        render();
      })
      .catch((error) => {
        showMessage(feedback, `Não foi possível carregar os dados: ${error.message}`, true);
      });
  };

  setupCategory({
    form: collectionForm,
    list: document.getElementById("lista-colecoes"),
    feedback: document.getElementById("feedback-colecoes"),
    endpoint: "/colecoes",
    singular: "coleção",
  });

  setupCategory({
    form: genreForm,
    list: document.getElementById("lista-generos"),
    feedback: document.getElementById("feedback-generos"),
    endpoint: "/genero",
    singular: "gênero",
  });
}

function initSuggestions() {
  const list = document.querySelector(".sugestoes");
  if (!list) return;
  list.replaceChildren();

  const message = document.createElement("p");
  message.className = "admin-feedback";
  list.before(message);

  const renderSuggestions = (suggestions) => {
    list.replaceChildren();

    if (suggestions.length === 0) {
      showMessage(message, "Nenhuma indicação pendente.");
      return;
    }

    showMessage(message, `${suggestions.length} indicação(ões) pendente(s).`);
    for (const suggestion of suggestions) {
      const item = document.createElement("li");
      item.className = "sugestao";

      const description = document.createElement("p");
      description.className = "sugestao__texto";
      description.textContent = suggestion.descricao;

      const removeButton = document.createElement("button");
      removeButton.className = "btn";
      removeButton.type = "button";
      removeButton.textContent = "Concluir";
      removeButton.addEventListener("click", async () => {
        removeButton.disabled = true;
        try {
          await apiRequest(`/indicacoes/${encodeURIComponent(suggestion.id)}`, {
            method: "PUT",
            body: JSON.stringify({ status: "indisponivel" }),
          });
          renderSuggestions(suggestions.filter(({ id }) => id !== suggestion.id));
        } catch (error) {
          removeButton.disabled = false;
          showMessage(message, `Não foi possível concluir a indicação: ${error.message}`, true);
        }
      });

      item.append(description, removeButton);
      list.append(item);
    }
  };

  showMessage(message, "Carregando indicações...");
  apiRequest("/indicacoes")
    .then(renderSuggestions)
    .catch((error) => {
      list.replaceChildren();
      showMessage(message, `Não foi possível carregar as indicações: ${error.message}`, true);
    });
}

function initLogout() {
    const button = document.getElementById("admin-logout");
    if (!button) return;

    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await apiRequest("/auth/logout", { method: "POST" });
        window.location.replace("login.html");
      } catch (error) {
        button.disabled = false;
        window.alert(`Não foi possível encerrar a sessão: ${error.message}`);
      }
    });
}

initHome();
initBookForm();
initCategories();
initSuggestions();
initLogout();
