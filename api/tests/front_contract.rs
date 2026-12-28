use app::http::contract;

#[test]
fn the_front_end_has_the_current_contract() -> laravel::Result<()> {
    for file in contract::files()? {
        assert!(
            std::fs::read_to_string(file.path)? == file.contents,
            "{} is out of date: run `laravel front:contract`",
            file.path
        );
    }

    Ok(())
}
