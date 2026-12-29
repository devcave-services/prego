//! `#[mcp::tool]`, re-exported and documented by `laravel-mcp`.

use proc_macro::TokenStream;
use proc_macro2::TokenStream as Tokens;
use quote::quote;
use syn::meta::ParseNestedMeta;
use syn::{Attribute, Error, Expr, ExprLit, FnArg, GenericArgument, ItemFn, Lit, LitStr, Meta, PathArguments, Type};

#[proc_macro_attribute]
pub fn tool(args: TokenStream, item: TokenStream) -> TokenStream {
    let mut options = Options::default();
    let parser = syn::meta::parser(|meta| options.parse(meta));
    syn::parse_macro_input!(args with parser);
    let handler = syn::parse_macro_input!(item as ItemFn);

    let registration = expand(options, &handler).unwrap_or_else(Error::into_compile_error);

    quote!(#handler #registration).into()
}

#[derive(Default)]
struct Options {
    name: Option<LitStr>,
    description: Option<LitStr>,
    method: Option<LitStr>,
}

impl Options {
    fn parse(&mut self, meta: ParseNestedMeta<'_>) -> syn::Result<()> {
        let option = if meta.path.is_ident("name") {
            &mut self.name
        } else if meta.path.is_ident("description") {
            &mut self.description
        } else if meta.path.is_ident("method") {
            &mut self.method
        } else {
            return Err(meta.error("`#[mcp::tool]` takes `name`, `description` and `method`"));
        };

        *option = Some(meta.value()?.parse()?);

        Ok(())
    }
}

/// What the handler's signature says about the tool's arguments.
#[derive(Default)]
struct Arguments<'a> {
    models: Vec<&'a Type>,
    query: Option<&'a Type>,
    body: Option<&'a Type>,
}

fn expand(options: Options, handler: &ItemFn) -> syn::Result<Tokens> {
    let function = &handler.sig.ident;
    let method = http_method(options.method.as_ref(), handler)?;
    let description = description(options.description, handler)?;
    let Arguments { models, query, body } = arguments(handler)?;

    let name = match options.name {
        Some(name) => quote!(::core::option::Option::Some(#name)),
        None => quote!(::core::option::Option::None),
    };
    let schema = |input: Option<&Type>| match input {
        Some(input) => quote!(::core::option::Option::Some(::mcp::__private::schema_of::<#input>)),
        None => quote!(::core::option::Option::None),
    };
    let (query, body) = (schema(query), schema(body));

    Ok(quote! {
        const _: () = {
            fn url(params: ::std::vec::Vec<(::std::string::String, ::std::string::String)>) -> ::laravel::Result<::std::string::String> {
                ::laravel::url::route(#function, params)
            }

            ::mcp::__private::inventory::submit! {
                ::mcp::ToolDefinition {
                    name: #name,
                    description: #description,
                    method: #method,
                    module: ::core::module_path!(),
                    function: ::core::stringify!(#function),
                    route_params: &[#(::mcp::__private::route_param::<#models>),*],
                    query: #query,
                    body: #body,
                    url,
                }
            }
        };
    })
}

/// The verb of the handler's route: resource actions imply theirs, any other handler names it.
fn http_method(option: Option<&LitStr>, handler: &ItemFn) -> syn::Result<String> {
    if let Some(method) = option {
        return match method.value().to_ascii_uppercase() {
            verb if ["GET", "POST", "PUT", "PATCH", "DELETE"].contains(&verb.as_str()) => Ok(verb),
            _ => Err(Error::new_spanned(
                method,
                "`method` is GET, POST, PUT, PATCH or DELETE",
            )),
        };
    }

    match handler.sig.ident.to_string().as_str() {
        "index" | "show" => Ok("GET".to_owned()),
        "store" => Ok("POST".to_owned()),
        "update" => Ok("PUT".to_owned()),
        "destroy" => Ok("DELETE".to_owned()),
        _ => Err(Error::new_spanned(
            &handler.sig.ident,
            "this isn't a resource action, so name its route's verb: `#[mcp::tool(method = \"POST\")]`",
        )),
    }
}

fn description(option: Option<LitStr>, handler: &ItemFn) -> syn::Result<String> {
    let description = match option {
        Some(description) => description.value(),
        None => doc_comment(&handler.attrs),
    };

    if description.trim().is_empty() {
        return Err(Error::new_spanned(
            &handler.sig.ident,
            "models choose tools by their description: add a doc comment or `description = \"..\"`",
        ));
    }

    Ok(description)
}

fn doc_comment(attributes: &[Attribute]) -> String {
    let lines: Vec<String> = attributes
        .iter()
        .filter(|attribute| attribute.path().is_ident("doc"))
        .filter_map(|attribute| match &attribute.meta {
            Meta::NameValue(doc) => match &doc.value {
                Expr::Lit(ExprLit {
                    lit: Lit::Str(line), ..
                }) => Some(line.value().trim().to_owned()),
                _ => None,
            },
            _ => None,
        })
        .collect();

    lines.join("\n").trim().to_owned()
}

fn arguments(handler: &ItemFn) -> syn::Result<Arguments<'_>> {
    let mut arguments = Arguments::default();

    for argument in &handler.sig.inputs {
        let FnArg::Typed(argument) = argument else { continue };
        let Type::Path(path) = &*argument.ty else { continue };
        let Some(extractor) = path.path.segments.last() else {
            continue;
        };

        match (extractor.ident.to_string().as_str(), inner(&extractor.arguments)) {
            ("Valid" | "Json", Some(input)) => arguments.body = Some(input),
            ("Query", Some(input)) => arguments.query = Some(input),
            // `Visible` is the application's own `Bound`, which also checks whose the record is...
            ("Bound" | "Visible", Some(model)) => arguments.models.push(model),
            ("Params", _) => {
                return Err(Error::new_spanned(
                    &argument.ty,
                    "`#[mcp::tool]` can't name the values of `Params`: take the route's model instead",
                ));
            }
            // Other extractors, such as `Authenticated<User>` and `Inject<T>`, aren't the client's to fill...
            ("Request" | "Session", None) | (_, Some(_)) => {}
            (_, None) => arguments.models.push(&argument.ty),
        }
    }

    Ok(arguments)
}

fn inner(arguments: &PathArguments) -> Option<&Type> {
    let PathArguments::AngleBracketed(arguments) = arguments else {
        return None;
    };

    arguments.args.iter().find_map(|argument| match argument {
        GenericArgument::Type(inner) => Some(inner),
        _ => None,
    })
}
